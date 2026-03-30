/**
 * 类型定义统一导出
 */

// 修改记录类型
export {
  EMRModification,
  ModificationType,
  Department,
  Doctor,
  EMRModificationInput,
} from './modification';

// 意图分类类型
export {
  IntentType,
  INTENT_TYPE_LABELS,
  ClassificationResult,
  ClassificationMetadata,
  ProgressCallback,
  LLMConfig,
  ClassificationSummary,
  ClassificationRequest,
  ClassificationResponse,
} from './intent';

// 统计分析类型
export {
  IntentDistribution,
  DepartmentIntentDistribution,
  DoctorIntentMatrix,
  TemporalDataPoint,
  TemporalPattern,
  DepartmentSummary,
  StatisticsResult,
  StatisticsOptions,
  StatisticsSummary,
} from './statistics';

// 配置管理类型
export {
  Config,
  LLMApiConfig,
  AnalysisConfig,
  PathConfig,
  EnvConfig,
  ConfigValidationResult,
  CLIArguments,
} from './config';
