/**
 * HTML报告生成器
 * 将统计数据渲染到HTML模板，生成可在浏览器中直接打开的独立HTML报告
 */

import * as fs from 'fs-extra';
import * as path from 'path';
import Handlebars from 'handlebars';
import {
  StatisticsResult,
  DepartmentIntentDistribution,
  DoctorIntentMatrix,
  calculateIntentDistribution,
  calculateDepartmentDistribution,
  calculateDoctorIntentMatrix,
  calculateTemporalPattern,
} from './statistics';
import { EMRModification } from '../utils/mockDataGenerator';
import { ClassificationResult } from './intentClassifier';

// ECharts CDN URL for inlining
const ECHARTS_CDN_URL = 'https://cdn.jsdelivr.net/npm/echarts@5.4.3/dist/echarts.min.js';

// 报告生成选项
export interface ReportOptions {
  outputPath?: string;        // 输出目录
  title?: string;             // 报告标题
  includeCharts?: boolean;    // 是否包含图表
  inlineEcharts?: boolean;    // 是否内联ECharts（离线模式）
  templatePath?: string;      // 自定义模板路径
}

// 注册Handlebars辅助函数
function registerHandlebarsHelpers(): void {
  // 加法辅助函数
  Handlebars.registerHelper('add', (a: number, b: number) => a + b);

  // 四舍五入百分比
  Handlebars.registerHelper('roundPercentage', (val?: number) => {
    return (val || 0).toFixed(1);
  });

  // 大于比较
  Handlebars.registerHelper('gt', (a: number, b: number) => a > b);

  // 小于比较
  Handlebars.registerHelper('lt', (a: number, b: number) => a < b);

  // JSON序列化
  Handlebars.registerHelper('json', (obj: unknown) => {
    return JSON.stringify(obj);
  });

  // 等于比较
  Handlebars.registerHelper('eq', (a: unknown, b: unknown) => a === b);
}

/**
 * 从CDN获取ECharts库内容
 */
async function fetchEcharts(): Promise<string> {
  try {
    const response = await fetch(ECHARTS_CDN_URL);
    if (!response.ok) {
      throw new Error(`Failed to fetch ECharts: ${response.status}`);
    }
    return await response.text();
  } catch (error) {
    console.warn('Failed to fetch ECharts from CDN, will use inline mode:', error);
    return '';
  }
}

/**
 * 准备图表数据
 */
export function renderChartData(statistics: StatisticsResult): {
  intentPieData: Array<{ value: number; name: string }>;
  departmentBarData: Array<{ name: string; value: number; detail: DepartmentIntentDistribution }>;
  temporalDataPoints: Array<{
    date: string;
    total: number;
    suspiciousRatio: number;
  }>;
} {
  // 意图分布饼图数据
  const intentPieData = [
    {
      value: statistics.overallIntentDistribution.byIntent.BENIGN_ADDITION || 0,
      name: '善意补充',
    },
    {
      value: statistics.overallIntentDistribution.byIntent.NEUTRAL_CORRECTION || 0,
      name: '中性修正',
    },
    {
      value: statistics.overallIntentDistribution.byIntent.SUSPICIOUS_CONCEALMENT || 0,
      name: '可疑掩盖',
    },
    {
      value: statistics.overallIntentDistribution.byIntent.UNCLEAR || 0,
      name: '不明确',
    },
  ];

  // 科室柱状图数据
  const departmentBarData = statistics.departmentDistributions.map((dept) => ({
    name: dept.departmentName,
    value: dept.suspiciousScore,
    detail: dept,
  }));

  // 时间趋势数据
  const temporalDataPoints = statistics.temporalPattern.dataPoints || [];

  return {
    intentPieData,
    departmentBarData,
    temporalDataPoints,
  };
}

/**
 * 渲染可疑医生表格数据
 */
export function renderDoctorTable(
  doctorMatrices: DoctorIntentMatrix[],
  limit: number = 20
): DoctorIntentMatrix[] {
  // 按可疑指数降序排序并限制数量
  return doctorMatrices
    .sort((a, b) => b.suspiciousScore - a.suspiciousScore)
    .slice(0, limit);
}

/**
 * 渲染典型案例数据（脱敏处理）
 */
export interface AnonymizedCase {
  id: string;
  patientId: string;
  doctorName: string;
  departmentName: string;
  modifyTime: string;
  recordType: string;
  intent: string;
  suspiciousScore: number;
  oldTextPreview: string;
  newTextPreview: string;
  reasoning: string;
}

/**
 * 脱敏处理修改记录用于展示
 */
function anonymizeText(text: string, maxLength: number = 100): string {
  if (!text) return '(空)';
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength) + '...';
}

/**
 * 生成脱敏的修改记录用于报告展示
 */
export function renderCaseExamples(
  modifications: EMRModification[],
  classifications: ClassificationResult[],
  options: {
    maxCases?: number;        // 最大案例数
    intentFilter?: string[];  // 只显示特定意图
    minSuspiciousScore?: number; // 最低可疑分数
  } = {}
): AnonymizedCase[] {
  const {
    maxCases = 10,
    intentFilter,
    minSuspiciousScore = 0,
  } = options;

  // 建立classification映射
  const classMap = new Map<string, ClassificationResult>();
  for (const c of classifications) {
    classMap.set(c.modificationId, c);
  }

  // 建立modification映射用于查找
  const modMap = new Map<string, EMRModification>();
  for (const m of modifications) {
    modMap.set(m.id, m);
  }

  // 筛选可疑案例
  const suspiciousCases: AnonymizedCase[] = [];

  for (const mod of modifications) {
    const classification = classMap.get(mod.id);
    if (!classification) continue;

    // 根据意图过滤
    if (intentFilter && intentFilter.length > 0) {
      if (!intentFilter.includes(classification.intent)) continue;
    }

    // 根据可疑分数过滤
    if (classification.intent === 'SUSPICIOUS_CONCEALMENT' || classification.intent === 'UNCLEAR') {
      if (classification.confidence < minSuspiciousScore) continue;
    }

    // 脱敏处理
    const caseItem: AnonymizedCase = {
      id: mod.id,
      patientId: `P${mod.patientId.replace(/\D/g, '').padStart(5, '0').substring(0, 5)}`,
      doctorName: `医生${mod.doctorName.charAt(0)}`,
      departmentName: mod.departmentName,
      modifyTime: mod.modifyTime,
      recordType: mod.recordType,
      intent: classification.intent,
      suspiciousScore: classification.confidence,
      oldTextPreview: anonymizeText(mod.oldText, 80),
      newTextPreview: anonymizeText(mod.newText, 80),
      reasoning: classification.reasoning,
    };

    suspiciousCases.push(caseItem);

    if (suspiciousCases.length >= maxCases) break;
  }

  // 按可疑分数降序排序
  suspiciousCases.sort((a, b) => b.suspiciousScore - a.suspiciousScore);

  return suspiciousCases;
}

/**
 * 生成完整报告
 */
export async function generateReport(
  statistics: StatisticsResult,
  modifications: EMRModification[],
  classifications: ClassificationResult[],
  options: ReportOptions = {}
): Promise<string> {
  const {
    outputPath,
    title = '病历修改意图分析报告',
    inlineEcharts = true,
  } = options;

  // 注册Helper
  registerHandlebarsHelpers();

  // 读取模板
  const templatePath = options.templatePath ||
    path.join(__dirname, '..', '..', 'templates', 'report.hbs');

  let templateSource: string;
  try {
    templateSource = await fs.readFile(templatePath, 'utf-8');
  } catch (error) {
    throw new Error(`Failed to read template at ${templatePath}: ${error}`);
  }

  // 编译模板
  const template = Handlebars.compile(templateSource);

  // 准备渲染数据
  const chartData = renderChartData(statistics);
  const doctorTable = renderDoctorTable(statistics.doctorMatrices);
  const caseExamples = renderCaseExamples(modifications, classifications, {
    maxCases: 10,
    intentFilter: ['SUSPICIOUS_CONCEALMENT', 'UNCLEAR'],
    minSuspiciousScore: 0.7,
  });

  // 构建完整的渲染上下文
  const context = {
    statistics: {
      ...statistics,
      doctorMatrices: doctorTable,
    },
    chartData,
    caseExamples,
    title,
    generatedAt: new Date().toLocaleString('zh-CN'),
  };

  // 渲染HTML
  let html = template(context);

  // 如果启用内联ECharts
  if (inlineEcharts) {
    try {
      console.log('正在获取ECharts库...');
      const echartsCode = await fetchEcharts();

      if (echartsCode) {
        // 将CDN引用替换为内联代码
        const cdnScriptRegex = /<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/echarts[^"]*"><\/script>/;
        const inlineScript = `<script>${echartsCode}</script>`;
        html = html.replace(cdnScriptRegex, inlineScript);
        console.log('ECharts已内联到报告中');
      } else {
        console.warn('无法获取ECharts，将使用备用图表方案');
        // 添加一个注释说明需要联网
        html = html.replace(
          '</body>',
          `<!-- 提示：ECharts未能内联，请确保网络连接或使用预生成报告 --></body>`
        );
      }
    } catch (error) {
      console.warn('内联ECharts失败:', error);
    }
  }

  // 如果指定了输出路径，则保存文件
  if (outputPath) {
    const outputDir = path.dirname(outputPath);
    await fs.ensureDir(outputDir);
    await fs.writeFile(outputPath, html, 'utf-8');
    console.log(`报告已生成: ${outputPath}`);
  }

  return html;
}

/**
 * 生成带时间戳的报告文件名
 */
export function generateReportFilename(prefix: string = 'report'): string {
  const now = new Date();
  const timestamp = now.toISOString()
    .replace(/T/, '_')
    .replace(/:/g, '-')
    .replace(/\..+/, '');
  return `${prefix}_${timestamp}.html`;
}

/**
 * 生成单个科室的完整统计报告（基于本科室数据重新计算）
 */
function calculateDepartmentStatistics(
  departmentCode: string,
  modifications: EMRModification[],
  classifications: ClassificationResult[]
): StatisticsResult {
  // 筛选本科室的数据
  const deptMods = modifications.filter((m) => m.departmentCode === departmentCode);
  if (deptMods.length === 0) {
    throw new Error(`科室 ${departmentCode} 无数据`);
  }

  // 建立本科室的分类映射
  const deptModIds = new Set(deptMods.map((m) => m.id));
  const deptClass = classifications.filter((c) => deptModIds.has(c.modificationId));

  // 重新计算本科室统计
  return {
    totalModifications: deptMods.length,
    overallIntentDistribution: calculateIntentDistribution(deptClass),
    departmentDistributions: calculateDepartmentDistribution(deptMods, deptClass),
    doctorMatrices: calculateDoctorIntentMatrix(deptMods, deptClass),
    temporalPattern: calculateTemporalPattern(deptMods, deptClass),
    generatedAt: new Date().toISOString(),
  };
}

/**
 * 生成单个科室报告
 */
export async function generateDepartmentReport(
  departmentCode: string,
  modifications: EMRModification[],
  classifications: ClassificationResult[],
  outputDir: string,
  options: ReportOptions = {}
): Promise<string> {
  // 重新计算该科室的统计数据
  const deptStats = calculateDepartmentStatistics(departmentCode, modifications, classifications);

  // 获取科室名称
  const deptName = deptStats.departmentDistributions[0]?.departmentName || departmentCode;

  // 生成安全的文件名（替换空格和特殊字符）
  const safeDeptName = deptName.replace(/[\s\/\\:*?"<>|]/g, '_');
  const filename = `${departmentCode}_${safeDeptName}_报告_${new Date().toISOString().slice(0, 10)}.html`;
  const outputPath = path.join(outputDir, filename);

  await generateReport(deptStats, modifications.filter(m => m.departmentCode === departmentCode), classifications, {
    outputPath,
    title: `${deptName} - 病历修改意图分析报告`,
    ...options,
  });

  return outputPath;
}

/**
 * 批量生成所有科室报告
 */
export async function generateDepartmentReports(
  modifications: EMRModification[],
  classifications: ClassificationResult[],
  outputDir: string,
  options: ReportOptions = {}
): Promise<Map<string, string>> {
  const reportPaths = new Map<string, string>();

  // 获取所有科室编码
  const departmentCodes = [...new Set(modifications.map((m) => m.departmentCode))];

  console.log(`\n正在生成 ${departmentCodes.length} 个科室报告...`);

  for (const deptCode of departmentCodes) {
    try {
      const outputPath = await generateDepartmentReport(
        deptCode,
        modifications,
        classifications,
        outputDir,
        options
      );
      reportPaths.set(deptCode, outputPath);
      console.log(`  ✓ ${deptCode} 报告已生成`);
    } catch (error) {
      console.warn(`  ✗ ${deptCode} 报告生成失败: ${error}`);
    }
  }

  console.log(`\n科室报告已生成 ${reportPaths.size}/${departmentCodes.length} 个`);

  return reportPaths;
}

export default {
  generateReport,
  generateReportFilename,
  generateDepartmentReports,
  renderChartData,
  renderDoctorTable,
  renderCaseExamples,
};