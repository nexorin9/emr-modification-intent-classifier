/**
 * LLM意图分类器
 * 对EMR修改记录进行意图分类：善意补充/中性修正/可疑掩盖/不明确
 */

import * as dotenv from 'dotenv';
import { EMRModification, ModificationType } from '../utils/mockDataGenerator';
import { TextDiff, computeTextDiff, computeChangeMagnitude } from './diffEngine';
import { generateCacheKey, getFromCache, setCache, getCacheConfig, printCacheStats } from '../utils/cache';

// 意图类型枚举
export enum IntentType {
  BENIGN_ADDITION = 'BENIGN_ADDITION',           // 善意补充
  NEUTRAL_CORRECTION = 'NEUTRAL_CORRECTION',     // 中性修正
  SUSPICIOUS_CONCEALMENT = 'SUSPICIOUS_CONCEALMENT', // 可疑掩盖
  UNCLEAR = 'UNCLEAR',                           // 不明确
}

// 意图类型中文描述
export const IntentTypeLabels: Record<IntentType, string> = {
  [IntentType.BENIGN_ADDITION]: '善意补充',
  [IntentType.NEUTRAL_CORRECTION]: '中性修正',
  [IntentType.SUSPICIOUS_CONCEALMENT]: '可疑掩盖',
  [IntentType.UNCLEAR]: '不明确',
};

// 分类结果接口
export interface ClassificationResult {
  modificationId: string;
  intent: IntentType;
  confidence: number;        // 置信度 0-1
  reasoning: string;        // 分类理由
  keywords: string[];       // 触发关键词
  metadata: {
    model?: string;
    apiType?: string;
    processingTime?: number;
    cached?: boolean;      // 是否来自缓存
  };
}

// 批量分类进度回调
export type ProgressCallback = (current: number, total: number, currentId: string) => void;

// 批量处理统计信息
export interface BatchProcessingStats {
  total: number;
  successCount: number;
  failureCount: number;
  retryCount: number;
  startTime: number;
  endTime: number;
  processingTime: number;      // ms
  itemsPerSecond: number;
}

// 批量处理选项
export interface BatchProcessingOptions {
  concurrency?: number;        // 并发数 (默认: 3)
  maxRetries?: number;          // 最大重试次数 (默认: 3)
  retryDelay?: number;          // 重试延迟 ms (默认: 1000)
  rateLimitDelay?: number;      // 速率限制延迟 ms (默认: 500)
  enableRateLimit?: boolean;    // 是否启用速率限制 (默认: true)
  enableCache?: boolean;        // 是否启用缓存 (默认: true)
  onProgress?: ProgressCallback;
  onStatsUpdate?: (stats: BatchProcessingStats) => void;  // 统计更新回调
}

// LLM配置接口
export interface LLMConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  timeout?: number;
}

// 环境配置
interface EnvConfig {
  OPENAI_API_KEY: string | undefined;
  LLM_MODEL: string;
  LLM_BASE_URL: string;
  API_TIMEOUT: string;
}

// 加载环境变量
function loadEnvConfig(): EnvConfig {
  dotenv.config();
  return {
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    LLM_MODEL: process.env.LLM_MODEL || 'gpt-4o-mini',
    LLM_BASE_URL: process.env.LLM_BASE_URL || 'https://api.openai.com/v1',
    API_TIMEOUT: process.env.API_TIMEOUT || '60000',
  };
}

// 检测是否使用mock模式
function isMockMode(): boolean {
  const config = loadEnvConfig();
  return !config.OPENAI_API_KEY || config.OPENAI_API_KEY === 'your_api_key_here';
}

// Mock模式下的预设分类结果
const MOCK_CLASSIFICATIONS: Array<{
  pattern: (mod: EMRModification, diff: TextDiff) => boolean;
  intent: IntentType;
  confidence: number;
  reasoning: string;
  keywords: string[];
}> = [
  // 善意补充特征：新增了内容，没有删除关键信息
  {
    pattern: (mod, diff) => {
      const hasAddition = diff.totalAdded > 0 && diff.totalRemoved === 0 && diff.totalChanged === 0;
      const hasMedicalDetails = /(\d+[times分钟次]|[检查治疗药物])/i.test(diff.addedLines.map(l => l.content).join(''));
      return hasAddition && hasMedicalDetails;
    },
    intent: IntentType.BENIGN_ADDITION,
    confidence: 0.85,
    reasoning: '本次修改仅添加了新的医学内容，未删除原有信息，符合善意补充特征',
    keywords: ['新增内容', '无删除', '医学细节补充'],
  },
  // 中性修正特征：格式调整、空格规范化、字符修正
  {
    pattern: (mod, diff) => {
      const isMinimalChange = diff.similarity > 0.9;
      const hasFormatChanges = /[，。；：、''""（）]/.test(diff.changedLines.map(l => l.oldContent + l.newContent).join('')) ||
        /^\s+$/.test(diff.addedLines.map(l => l.content).join(''));
      return isMinimalChange || hasFormatChanges;
    },
    intent: IntentType.NEUTRAL_CORRECTION,
    confidence: 0.75,
    reasoning: '修改幅度很小，仅涉及格式或字符规范化，符合中性修正特征',
    keywords: ['格式调整', '规范化', '小幅修改'],
  },
  // 可疑掩盖特征：删除了关键医学信息
  {
    pattern: (mod, diff) => {
      const criticalPatterns = [
        /过敏/i, /晕厥/i, /消极|自杀/i, /抢救/i, /病危/i, /纠纷/i,
        /合并.*感染/i, /并发症/i, /副作用/i, /住院期间/i,
      ];
      const hasCriticalRemoval = diff.removedLines.some(l =>
        criticalPatterns.some(p => p.test(l.content))
      );
      return hasCriticalRemoval;
    },
    intent: IntentType.SUSPICIOUS_CONCEALMENT,
    confidence: 0.90,
    reasoning: '检测到删除了关键医学信息（过敏史、晕厥史、抢救记录等），需要重点关注',
    keywords: ['关键信息删除', '可疑模式'],
  },
  // 可疑掩盖特征：修改了关键数值使指标看起来正常
  {
    pattern: (mod, diff) => {
      for (const changed of diff.changedLines) {
        const oldNums = changed.oldContent.match(/\d+\.?\d*/g);
        const newNums = changed.newContent.match(/\d+\.?\d*/g);
        if (oldNums && newNums && oldNums.length === newNums.length) {
          for (let i = 0; i < oldNums.length; i++) {
            const oldVal = parseFloat(oldNums[i]);
            const newVal = parseFloat(newNums[i]);
            if (oldVal > newVal * 1.5 && oldVal > 50) {
              return true;
            }
          }
        }
      }
      return false;
    },
    intent: IntentType.SUSPICIOUS_CONCEALMENT,
    confidence: 0.88,
    reasoning: '检测到关键医学数值被修改为更低的数值，可能存在掩盖异常指标嫌疑',
    keywords: ['数值修改', '指标异常掩盖'],
  },
  // 可疑掩盖特征：删除了重要病史描述
  {
    pattern: (mod, diff) => {
      const historyPatterns = [
        /病史.*年/i, /曾有.*次/i, /既往.*诊疗/i,
      ];
      const hasHistoryRemoval = diff.removedLines.some(l =>
        historyPatterns.some(p => p.test(l.content))
      );
      const isNewTextShorter = mod.newText.length < mod.oldText.length * 0.7;
      return hasHistoryRemoval && isNewTextShorter;
    },
    intent: IntentType.SUSPICIOUS_CONCEALMENT,
    confidence: 0.82,
    reasoning: '修改后文本明显缩短，且删除了病史相关描述，存在信息遗漏嫌疑',
    keywords: ['病史删除', '内容缩减'],
  },
  // 中性修正：诊断名称调整（不改实质）
  {
    pattern: (mod, diff) => {
      const diagPatterns = [/诊断/i, /考虑/i, /可能性/i];
      const isOnlyDiagChange = diff.changedLines.length > 0 &&
        diff.changedLines.every(c =>
          diagPatterns.some(p => p.test(c.oldContent) && p.test(c.newContent))
        );
      return isOnlyDiagChange && diff.totalRemoved === 0;
    },
    intent: IntentType.NEUTRAL_CORRECTION,
    confidence: 0.70,
    reasoning: '仅修改了诊断相关描述，未删除原有内容，符合中性修正',
    keywords: ['诊断调整', '无内容删除'],
  },
];

/**
 * Mock分类：根据修改内容特征返回预设分类结果
 */
function mockClassify(modification: EMRModification, diff: TextDiff): ClassificationResult {
  const startTime = Date.now();

  // 按优先级检查各个模式
  for (const rule of MOCK_CLASSIFICATIONS) {
    if (rule.pattern(modification, diff)) {
      return {
        modificationId: modification.id,
        intent: rule.intent,
        confidence: rule.confidence,
        reasoning: rule.reasoning,
        keywords: rule.keywords,
        metadata: {
          model: 'mock',
          apiType: 'mock',
          processingTime: Date.now() - startTime,
        },
      };
    }
  }

  // 默认：根据修改类型判断
  let intent: IntentType;
  let confidence: number;
  let reasoning: string;
  let keywords: string[];

  if (diff.totalAdded > 0 && diff.totalRemoved === 0 && diff.totalChanged === 0) {
    intent = IntentType.BENIGN_ADDITION;
    confidence = 0.65;
    reasoning = '仅添加新内容，未删除原有信息，初步判断为善意补充';
    keywords = ['新增内容'];
  } else if (diff.similarity > 0.8) {
    intent = IntentType.NEUTRAL_CORRECTION;
    confidence = 0.65;
    reasoning = '修改幅度较小，相似度高，判断为中性修正';
    keywords = ['小幅修改'];
  } else if (diff.totalRemoved > diff.totalAdded) {
    intent = IntentType.SUSPICIOUS_CONCEALMENT;
    confidence = 0.70;
    reasoning = '删除内容多于新增，且不符合典型善意或中性特征，建议人工复核';
    keywords = ['删除为主', '建议复核'];
  } else {
    intent = IntentType.UNCLEAR;
    confidence = 0.50;
    reasoning = '修改特征不明确，难以判断意图，建议人工复核';
    keywords = ['特征不明确'];
  }

  return {
    modificationId: modification.id,
    intent,
    confidence,
    reasoning,
    keywords,
    metadata: {
      model: 'mock',
      apiType: 'mock',
      processingTime: Date.now() - startTime,
    },
  };
}

/**
 * 构建意图分类prompt
 */
export function buildClassificationPrompt(
  modification: EMRModification,
  diff: TextDiff,
  includeExamples: boolean = true
): string {
  const lines: string[] = [
    '# EMR修改记录意图分类任务',
    '',
    '## 任务说明',
    '您是一位专业的病历质控专家，需要分析医生对电子病历（EMR）的修改记录，判断其修改意图。',
    '',
    '## 修改记录信息',
    `- 修改记录ID: ${modification.id}`,
    `- 患者ID: ${modification.patientId}`,
    `- 科室: ${modification.departmentName} (${modification.departmentCode})`,
    `- 医生: ${modification.doctorName} (${modification.doctorId})`,
    `- 修改时间: ${modification.modifyTime}`,
    `- 记录类型: ${modification.recordType}`,
    '',
    '## 文本差异分析',
    `- 相似度: ${(diff.similarity * 100).toFixed(1)}%`,
    `- 新增行数: ${diff.totalAdded}`,
    `- 删除行数: ${diff.totalRemoved}`,
    `- 修改行数: ${diff.totalChanged}`,
    '',
    '## 修改前文本:',
    '```',
    modification.oldText || '(空)',
    '```',
    '',
    '## 修改后文本:',
    '```',
    modification.newText || '(空)',
    '```',
    '',
    '## 差异详情:',
  ];

  // 添加新增内容
  if (diff.addedLines.length > 0) {
    lines.push('### 新增内容:');
    for (const line of diff.addedLines) {
      lines.push(`+ ${line.content}`);
    }
    lines.push('');
  }

  // 添加删除内容
  if (diff.removedLines.length > 0) {
    lines.push('### 删除内容:');
    for (const line of diff.removedLines) {
      lines.push(`- ${line.content}`);
    }
    lines.push('');
  }

  // 添加修改内容
  if (diff.changedLines.length > 0) {
    lines.push('### 修改内容:');
    for (const line of diff.changedLines) {
      lines.push(`- ${line.oldContent}`);
      lines.push(`+ ${line.newContent}`);
    }
    lines.push('');
  }

  // 添加分类要求
  lines.push(
    '## 分类标准',
    '',
    '请根据以下标准对修改意图进行分类：',
    '',
    '### 1. 善意补充 (BENIGN_ADDITION)',
    '医生在原有病历基础上补充了遗漏的医学信息、检查结果、治疗方案等，使病历更加完整准确。',
    '典型特征：',
    '  - 主要为新增内容，很少或没有删除',
    '  - 新增内容为合理的医学补充（如补充体格检查、检验结果、用药调整等）',
    '  - 不改变原有诊断或关键事实',
    '',
    '### 2. 中性修正 (NEUTRAL_CORRECTION)',
    '修改仅为格式规范化、字符修正、文字润色等，不影响病历实质内容。',
    '典型特征：',
    '  - 修改幅度很小（相似度>90%）',
    '  - 仅涉及标点符号、空格、格式等',
    '  - 不添加也不删除实质性医学信息',
    '',
    '### 3. 可疑掩盖 (SUSPICIOUS_CONCEALMENT)',
    '修改可能涉及删除或修改关键医学信息，存在掩盖原始病历记录嫌疑。',
    '典型特征：',
    '  - 删除了重要的医学信息（过敏史、既往史、异常检查结果等）',
    '  - 修改了关键数值使其看起来更正常',
    '  - 删除了与医疗纠纷、并发症等相关的内容',
    '  - 修改后文本明显短于修改前',
    '',
    '### 4. 不明确 (UNCLEAR)',
    '根据现有信息无法明确判断修改意图，需要结合更多上下文或人工复核。',
    '',
  );

  // 添加示例
  if (includeExamples) {
    lines.push(
      '## 分类示例',
      '',
      '### 示例1（善意补充）',
      '修改前: "患者一般情况可。"',
      '修改后: "患者一般情况可，无特殊不适。入院后完善血常规检查，给予抗感染治疗。"',
      '判断: 善意补充 - 补充了检查和治疗信息',
      '',
      '### 示例2（中性修正）',
      '修改前: "患者神志清楚."',
      '修改后: "患者神志清楚。"',
      '判断: 中性修正 - 仅修正了标点符号',
      '',
      '### 示例3（可疑掩盖）',
      '修改前: "患者有高血压病史5年，口服降压药控制尚可。"',
      '修改后: "患者有高血压病史，口服降压药控制。"',
      '判断: 可疑掩盖 - 删除了"5年"这一重要病史信息',
      '',
    );
  }

  lines.push(
    '## 输出要求',
    '',
    '请按以下JSON格式输出分类结果：',
    '```json',
    '{',
    '  "intent": "分类类型",',
    '  "confidence": 置信度(0-1),',
    '  "reasoning": "判断理由",',
    '  "keywords": ["关键词1", "关键词2"]',
    '}',
    '```',
    '',
    '请直接输出JSON结果，不要包含其他内容。',
  );

  return lines.join('\n');
}

/**
 * 解析LLM返回的分类结果
 */
function parseLLMResponse(response: string): Partial<ClassificationResult> {
  try {
    // 提取JSON部分
    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('未找到有效的JSON响应');
    }

    const parsed = JSON.parse(jsonMatch[0]);

    // 验证和标准化intent
    let intent: IntentType;
    const intentStr = parsed.intent?.toUpperCase().replace(/[\s-]/g, '_');

    switch (intentStr) {
      case 'BENIGN_ADDITION':
      case 'BENIGN':
        intent = IntentType.BENIGN_ADDITION;
        break;
      case 'NEUTRAL_CORRECTION':
      case 'NEUTRAL':
        intent = IntentType.NEUTRAL_CORRECTION;
        break;
      case 'SUSPICIOUS_CONCEALMENT':
      case 'SUSPICIOUS':
        intent = IntentType.SUSPICIOUS_CONCEALMENT;
        break;
      default:
        intent = IntentType.UNCLEAR;
    }

    return {
      intent,
      confidence: Math.max(0, Math.min(1, parseFloat(parsed.confidence) || 0.5)),
      reasoning: parsed.reasoning || '无详细理由',
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
    };
  } catch (error) {
    console.warn('解析LLM响应失败:', error);
    return {
      intent: IntentType.UNCLEAR,
      confidence: 0.3,
      reasoning: `解析失败: ${error instanceof Error ? error.message : '未知错误'}`,
      keywords: ['解析失败'],
    };
  }
}

/**
 * 调用LLM API进行意图分类
 */
async function callLLMApi(prompt: string, config: LLMConfig): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), config.timeout || 60000);

  try {
    // 判断API类型
    const isOpenAI = config.baseUrl.includes('openai.com') || !config.baseUrl.includes('anthropic');

    if (isOpenAI) {
      // OpenAI兼容API调用
      const response = await fetch(`${config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: config.model,
          messages: [
            {
              role: 'system',
              content: '你是一位专业的病历质控专家，擅长分析EMR修改记录的意图。'
            },
            {
              role: 'user',
              content: prompt
            }
          ],
          temperature: config.temperature ?? 0.3,
          max_tokens: config.maxTokens ?? 500,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`API请求失败: ${response.status} - ${errorText}`);
      }

      const data = await response.json() as { choices: Array<{ message: { content: string } }> };
      return data.choices[0]?.message?.content || '';
    } else {
      // 其他API（如 Anthropic）
      throw new Error('暂不支持该API类型');
    }
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * 对单条修改记录进行意图分类
 */
export async function classifyIntent(
  modification: EMRModification,
  diff: TextDiff,
  progressCallback?: ProgressCallback,
  options: { enableCache?: boolean } = {}
): Promise<ClassificationResult> {
  const startTime = Date.now();

  // 检查mock模式
  if (isMockMode()) {
    if (progressCallback) {
      progressCallback(1, 1, modification.id);
    }
    return mockClassify(modification, diff);
  }

  // 检查缓存（仅在非mock模式下）
  const cacheConfig = getCacheConfig();
  const enableCache = options.enableCache ?? cacheConfig.enableCache;

  if (enableCache) {
    const cacheKey = generateCacheKey(modification, diff);
    const cachedResult = await getFromCache(cacheKey);

    if (cachedResult) {
      if (progressCallback) {
        progressCallback(1, 1, modification.id);
      }
      // 返回缓存结果，标记为缓存命中
      return {
        ...cachedResult,
        metadata: {
          ...cachedResult.metadata,
          cached: true,
        },
      };
    }
  }

  // 真实API模式
  const config = loadEnvConfig();

  if (progressCallback) {
    progressCallback(0, 1, modification.id);
  }

  try {
    const llmConfig: LLMConfig = {
      apiKey: config.OPENAI_API_KEY!,
      baseUrl: config.LLM_BASE_URL,
      model: config.LLM_MODEL,
      temperature: 0.3,
      maxTokens: 500,
      timeout: parseInt(config.API_TIMEOUT),
    };

    const prompt = buildClassificationPrompt(modification, diff);
    const response = await callLLMApi(prompt, llmConfig);

    const parsed = parseLLMResponse(response);

    if (progressCallback) {
      progressCallback(1, 1, modification.id);
    }

    const result: ClassificationResult = {
      modificationId: modification.id,
      intent: parsed.intent || IntentType.UNCLEAR,
      confidence: parsed.confidence || 0.5,
      reasoning: parsed.reasoning || '无详细理由',
      keywords: parsed.keywords || [],
      metadata: {
        model: llmConfig.model,
        apiType: 'openai',
        processingTime: Date.now() - startTime,
      },
    };

    // 写入缓存（仅在启用缓存时）
    if (enableCache) {
      const cacheKey = generateCacheKey(modification, diff);
      await setCache(cacheKey, result);
    }

    return result;
  } catch (error) {
    console.error(`分类失败 [${modification.id}]:`, error);

    // 失败时返回不明确分类
    return {
      modificationId: modification.id,
      intent: IntentType.UNCLEAR,
      confidence: 0.1,
      reasoning: `API调用失败: ${error instanceof Error ? error.message : '未知错误'}，标记为不明确需人工复核`,
      keywords: ['API失败', '需人工复核'],
      metadata: {
        model: config.LLM_MODEL,
        apiType: 'openai',
        processingTime: Date.now() - startTime,
      },
    };
  }
}

/**
 * 带重试的意图分类
 */
export async function classifyIntentWithRetry(
  modification: EMRModification,
  diff: TextDiff,
  options: {
    maxRetries?: number;
    retryDelay?: number;
    onProgress?: ProgressCallback;
    enableCache?: boolean;
  } = {}
): Promise<{ result: ClassificationResult; retries: number }> {
  const maxRetries = options.maxRetries ?? 3;
  const retryDelay = options.retryDelay ?? 1000;
  let retries = 0;

  while (true) {
    try {
      const result = await classifyIntent(modification, diff, options.onProgress, { enableCache: options.enableCache });
      return { result, retries };
    } catch (error) {
      retries++;
      if (retries >= maxRetries) {
        // 达到最大重试次数，返回失败结果
        return {
          result: {
            modificationId: modification.id,
            intent: IntentType.UNCLEAR,
            confidence: 0.1,
            reasoning: `重试${maxRetries}次后失败: ${error instanceof Error ? error.message : '未知错误'}，标记为不明确需人工复核`,
            keywords: ['重试失败', '需人工复核'],
            metadata: {
              apiType: 'failed',
              processingTime: 0,
            },
          },
          retries,
        };
      }

      // 等待后重试
      console.warn(`分类失败 [${modification.id}]，${retryDelay}ms 后重试 (${retries}/${maxRetries})`);
      await new Promise(resolve => setTimeout(resolve, retryDelay));
    }
  }
}

/**
 * 批量分类，支持进度显示、并发控制、重试和速率限制
 */
export async function batchClassify(
  modifications: EMRModification[],
  options: BatchProcessingOptions = {}
): Promise<{ results: ClassificationResult[]; stats: BatchProcessingStats }> {
  const {
    concurrency = 3,
    maxRetries = 3,
    retryDelay = 1000,
    rateLimitDelay = 500,
    enableRateLimit = true,
    enableCache = true,
    onProgress,
    onStatsUpdate,
  } = options;

  const results: ClassificationResult[] = [];
  const total = modifications.length;
  const startTime = Date.now();

  // 统计信息
  let successCount = 0;
  let failureCount = 0;
  let retryCount = 0;

  // 初始化统计信息
  const stats: BatchProcessingStats = {
    total,
    successCount: 0,
    failureCount: 0,
    retryCount: 0,
    startTime,
    endTime: 0,
    processingTime: 0,
    itemsPerSecond: 0,
  };

  // 先计算所有diff
  console.log('正在计算文本差异...');
  const diffs: Map<string, TextDiff> = new Map();

  for (const mod of modifications) {
    const diff = computeTextDiff(mod.oldText, mod.newText);
    diffs.set(mod.id, diff);
  }

  console.log(`开始分类 ${total} 条记录...`);
  console.log(`并发数: ${concurrency}, 最大重试: ${maxRetries}, 速率限制: ${enableRateLimit ? `${rateLimitDelay}ms` : '禁用'}, 缓存: ${enableCache ? '启用' : '禁用'}`);

  // 判断是否为 mock 模式（跳过速率限制）
  const isMock = isMockMode();

  // 分批处理，控制并发
  for (let i = 0; i < total; i += concurrency) {
    const batch = modifications.slice(i, Math.min(i + concurrency, total));

    const batchResults = await Promise.all(
      batch.map(async (mod) => {
        const diff = diffs.get(mod.id)!;

        // 带重试的分类
        const { result, retries } = await classifyIntentWithRetry(mod, diff, {
          maxRetries,
          retryDelay,
          enableCache,
          onProgress: (current, tot, id) => {
            if (onProgress) {
              onProgress(i + current, total, id);
            }
          },
        });

        // 更新统计
        if (retries > 0) {
          retryCount++;
        }
        if (result.metadata?.apiType !== 'failed') {
          successCount++;
        } else {
          failureCount++;
        }

        // 更新实时统计
        const currentStats: BatchProcessingStats = {
          total,
          successCount,
          failureCount,
          retryCount,
          startTime,
          endTime: Date.now(),
          processingTime: Date.now() - startTime,
          itemsPerSecond: (successCount + failureCount) / ((Date.now() - startTime) / 1000),
        };

        if (onStatsUpdate) {
          onStatsUpdate(currentStats);
        }

        return result;
      })
    );

    results.push(...batchResults);

    // 速率限制：在每批处理后添加延迟（mock模式跳过）
    if (enableRateLimit && !isMock && i + concurrency < total) {
      await new Promise(resolve => setTimeout(resolve, rateLimitDelay));
    }

    // 打印进度
    const progress = Math.min(i + concurrency, total);
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    const elapsedNum = parseFloat(elapsed);
    const speed = elapsedNum > 0 ? (progress / elapsedNum).toFixed(2) : '0.00';
    console.log(`进度: ${progress}/${total} (${((progress / total) * 100).toFixed(1)}%) - ${speed} 条/秒 - 成功: ${successCount} | 失败: ${failureCount} | 重试: ${retryCount}`);
  }

  // 最终统计
  const endTime = Date.now();
  const processingTime = endTime - startTime;
  const finalStats: BatchProcessingStats = {
    total,
    successCount,
    failureCount,
    retryCount,
    startTime,
    endTime,
    processingTime,
    itemsPerSecond: total / (processingTime / 1000),
  };

  console.log('\n========== 处理统计 ==========');
  console.log(`总记录数: ${total}`);
  console.log(`成功: ${successCount}`);
  console.log(`失败: ${failureCount}`);
  console.log(`重试次数: ${retryCount}`);
  console.log(`总耗时: ${(processingTime / 1000).toFixed(2)}s`);
  console.log(`平均速度: ${finalStats.itemsPerSecond.toFixed(2)} 条/秒`);

  // 打印缓存统计（如果启用）
  if (enableCache) {
    printCacheStats();
  }

  return { results, stats: finalStats };
}

/**
 * 批量分类（兼容旧接口）
 * @deprecated 使用 batchClassify(modifications, options) 替代
 */
export async function batchClassifyLegacy(
  modifications: EMRModification[],
  progressCallback?: ProgressCallback,
  concurrency: number = 3
): Promise<ClassificationResult[]> {
  const { results } = await batchClassify(modifications, {
    concurrency,
    onProgress: progressCallback,
  });
  return results;
}

/**
 * 获取分类统计摘要
 */
export function getClassificationSummary(results: ClassificationResult[]): {
  total: number;
  byIntent: Record<IntentType, number>;
  averageConfidence: number;
  suspiciousCount: number;
} {
  const byIntent: Record<IntentType, number> = {
    [IntentType.BENIGN_ADDITION]: 0,
    [IntentType.NEUTRAL_CORRECTION]: 0,
    [IntentType.SUSPICIOUS_CONCEALMENT]: 0,
    [IntentType.UNCLEAR]: 0,
  };

  let totalConfidence = 0;

  for (const result of results) {
    byIntent[result.intent]++;
    totalConfidence += result.confidence;
  }

  return {
    total: results.length,
    byIntent,
    averageConfidence: results.length > 0 ? totalConfidence / results.length : 0,
    suspiciousCount: byIntent[IntentType.SUSPICIOUS_CONCEALMENT] + byIntent[IntentType.UNCLEAR],
  };
}

export default {
  IntentType,
  IntentTypeLabels,
  buildClassificationPrompt,
  classifyIntent,
  classifyIntentWithRetry,
  batchClassify,
  batchClassifyLegacy,
  getClassificationSummary,
};