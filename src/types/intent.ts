/**
 * 意图分类类型定义
 */

// 意图类型枚举
export enum IntentType {
  BENIGN_ADDITION = 'BENIGN_ADDITION',           // 善意补充
  NEUTRAL_CORRECTION = 'NEUTRAL_CORRECTION',     // 中性修正
  SUSPICIOUS_CONCEALMENT = 'SUSPICIOUS_CONCEALMENT', // 可疑掩盖
  UNCLEAR = 'UNCLEAR',                           // 不明确
}

// 意图类型中文标签
export const INTENT_TYPE_LABELS: Record<IntentType, string> = {
  [IntentType.BENIGN_ADDITION]: '善意补充',
  [IntentType.NEUTRAL_CORRECTION]: '中性修正',
  [IntentType.SUSPICIOUS_CONCEALMENT]: '可疑掩盖',
  [IntentType.UNCLEAR]: '不明确',
};

// 分类结果元数据
export interface ClassificationMetadata {
  model?: string;
  apiType?: string;
  processingTime?: number;
  cached?: boolean;  // Whether result was from cache
}

// 分类结果接口
export interface ClassificationResult {
  modificationId: string;
  intent: IntentType;
  confidence: number;        // 置信度 0-1
  reasoning: string;        // 分类理由
  keywords: string[];       // 触发关键词
  metadata: ClassificationMetadata;
}

// 批量分类进度回调
export type ProgressCallback = (current: number, total: number, currentId: string) => void;

// LLM配置接口
export interface LLMConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  timeout?: number;
}

// 分类摘要
export interface ClassificationSummary {
  total: number;
  byIntent: Record<IntentType, number>;
  averageConfidence: number;
  suspiciousCount: number;
}

// 分类请求
export interface ClassificationRequest {
  modificationId: string;
  oldText: string;
  newText: string;
  metadata?: Record<string, unknown>;
}

// 分类响应
export interface ClassificationResponse {
  success: boolean;
  result?: ClassificationResult;
  error?: string;
}
