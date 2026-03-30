/**
 * 配置管理类型定义
 */

// LLM API配置
export interface LLMApiConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
  timeout: number;
  rateLimit: number;
}

// 分析配置
export interface AnalysisConfig {
  mockMode: boolean;
  concurrency: number;
  cacheEnabled: boolean;
  cacheTTL: number;
}

// 路径配置
export interface PathConfig {
  dataDir: string;
  templateDir: string;
  outputDir: string;
  cacheDir: string;
  logDir: string;
}

// 完整配置接口
export interface Config {
  nodeEnv: string;
  logLevel: string;
  llm: LLMApiConfig;
  analysis: AnalysisConfig;
  paths: PathConfig;
}

// 环境变量映射
export interface EnvConfig {
  NODE_ENV?: string;
  LOG_LEVEL?: string;
  OPENAI_API_KEY?: string;
  LLM_MODEL?: string;
  LLM_BASE_URL?: string;
  API_TIMEOUT?: string;
  API_RATE_LIMIT?: string;
  CONCURRENCY?: string;
  CACHE_ENABLED?: string;
  CACHE_TTL?: string;
}

// 配置验证结果
export interface ConfigValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

// CLI参数
export interface CLIArguments {
  input?: string;
  output?: string;
  format?: 'json' | 'csv' | 'html';
  apiKey?: string;
  mock?: boolean;
  noCache?: boolean;
  department?: string;
  concurrency?: number;
  help?: boolean;
  version?: boolean;
}
