/**
 * 统计分析模块
 * 对分类结果进行多维度统计分析（科室维度、医生维度、时间维度、修改类型维度）
 */

import { EMRModification } from '../utils/mockDataGenerator';
import { ClassificationResult, IntentType } from './intentClassifier';

// ============= 类型定义 =============

// 意图分布统计
export interface IntentDistribution {
  total: number;
  byIntent: Record<IntentType, number>;
  percentageByIntent: Record<IntentType, number>;
  intentLabels: Record<IntentType, string>;
}

// 科室意图分布
export interface DepartmentIntentDistribution {
  departmentCode: string;
  departmentName: string;
  total: number;
  byIntent: Record<IntentType, number>;
  percentageByIntent: Record<IntentType, number>;
  suspiciousScore: number; // 科室可疑指数
}

// 医生意图矩阵
export interface DoctorIntentMatrix {
  doctorId: string;
  doctorName: string;
  departmentCode: string;
  departmentName: string;
  total: number;
  byIntent: Record<IntentType, number>;
  percentageByIntent: Record<IntentType, number>;
  suspiciousScore: number;
}

// 时间趋势数据点
export interface TemporalDataPoint {
  date: string; // YYYY-MM-DD 格式
  week?: string; // YYYY-Www 格式
  total: number;
  byIntent: Record<IntentType, number>;
  suspiciousRatio: number; // 可疑修改比例
}

// 时间趋势分析结果
export interface TemporalPattern {
  period: 'daily' | 'weekly';
  dataPoints: TemporalDataPoint[];
  overallTrend: 'increasing' | 'decreasing' | 'stable';
  suspiciousTrend: 'increasing' | 'decreasing' | 'stable';
  peakDate?: string;
  peakSuspiciousRatio?: number;
}

// 科室摘要
export interface DepartmentSummary {
  departmentCode: string;
  departmentName: string;
  totalModifications: number;
  intentDistribution: Record<IntentType, number>;
  suspiciousScore: number;
  suspiciousRank: number; // 在所有科室中的可疑指数排名
  topSuspiciousDoctors: Array<{
    doctorId: string;
    doctorName: string;
    suspiciousScore: number;
    suspiciousCount: number;
  }>;
  trend: 'increasing' | 'decreasing' | 'stable';
  recommendation: string;
}

// 完整的统计结果
export interface StatisticsResult {
  totalModifications: number;
  overallIntentDistribution: IntentDistribution;
  departmentDistributions: DepartmentIntentDistribution[];
  doctorMatrices: DoctorIntentMatrix[];
  temporalPattern: TemporalPattern;
  generatedAt: string;
}

// 辅助函数：将 IntentType 数组转换为 Record
function intentArrayToRecord(values: IntentType[]): Record<IntentType, number> {
  return {
    [IntentType.BENIGN_ADDITION]: 0,
    [IntentType.NEUTRAL_CORRECTION]: 0,
    [IntentType.SUSPICIOUS_CONCEALMENT]: 0,
    [IntentType.UNCLEAR]: 0,
  };
}

// 意图类型标签
export const INTENT_LABELS: Record<IntentType, string> = {
  [IntentType.BENIGN_ADDITION]: '善意补充',
  [IntentType.NEUTRAL_CORRECTION]: '中性修正',
  [IntentType.SUSPICIOUS_CONCEALMENT]: '可疑掩盖',
  [IntentType.UNCLEAR]: '不明确',
};

// 意图严重性权重（用于计算可疑指数）
const INTENT_SEVERITY: Record<IntentType, number> = {
  [IntentType.BENIGN_ADDITION]: -1,    // 善意降低可疑度
  [IntentType.NEUTRAL_CORRECTION]: 0,  // 中性不影响
  [IntentType.SUSPICIOUS_CONCEALMENT]: 5, // 可疑显著增加可疑度
  [IntentType.UNCLEAR]: 2,              // 不明确适度增加可疑度
};

/**
 * 计算单条记录的可疑得分
 */
function calculateSingleScore(intent: IntentType, confidence: number): number {
  const baseScore = INTENT_SEVERITY[intent];
  // 根据置信度调整：置信度越高，权重越明确
  return baseScore * confidence;
}

/**
 * 计算整体意图分布统计
 */
export function calculateIntentDistribution(
  classifications: ClassificationResult[]
): IntentDistribution {
  const byIntent = intentArrayToRecord([]);
  let total = 0;

  for (const c of classifications) {
    byIntent[c.intent]++;
    total++;
  }

  const percentageByIntent = intentArrayToRecord([]);
  for (const intent of Object.keys(byIntent) as IntentType[]) {
    percentageByIntent[intent] = total > 0 ? (byIntent[intent] / total) * 100 : 0;
  }

  return {
    total,
    byIntent,
    percentageByIntent,
    intentLabels: INTENT_LABELS,
  };
}

/**
 * 计算科室意图分布统计
 * @param modifications EMR修改记录列表（包含科室信息）
 * @param classifications 分类结果列表
 * @returns 按科室分组的意图分布
 */
export function calculateDepartmentDistribution(
  modifications: EMRModification[],
  classifications: ClassificationResult[]
): DepartmentIntentDistribution[] {
  // 建立 modificationId -> modification 的映射
  const modMap = new Map<string, EMRModification>();
  for (const mod of modifications) {
    modMap.set(mod.id, mod);
  }

  // 建立 classificationMap
  const classMap = new Map<string, ClassificationResult>();
  for (const c of classifications) {
    classMap.set(c.modificationId, c);
  }

  // 按科室分组统计
  const deptStats = new Map<string, {
    departmentName: string;
    total: number;
    byIntent: Record<IntentType, number>;
    suspiciousScore: number;
  }>();

  for (const mod of modifications) {
    const classification = classMap.get(mod.id);
    if (!classification) continue;

    if (!deptStats.has(mod.departmentCode)) {
      deptStats.set(mod.departmentCode, {
        departmentName: mod.departmentName,
        total: 0,
        byIntent: intentArrayToRecord([]),
        suspiciousScore: 0,
      });
    }

    const stats = deptStats.get(mod.departmentCode)!;
    stats.total++;
    stats.byIntent[classification.intent]++;
    stats.suspiciousScore += calculateSingleScore(classification.intent, classification.confidence);
  }

  // 转换为数组并计算百分比
  const result: DepartmentIntentDistribution[] = [];
  for (const [code, stats] of deptStats) {
    const percentageByIntent = intentArrayToRecord([]);
    for (const intent of Object.keys(stats.byIntent) as IntentType[]) {
      percentageByIntent[intent] = stats.total > 0
        ? (stats.byIntent[intent] / stats.total) * 100
        : 0;
    }

    result.push({
      departmentCode: code,
      departmentName: stats.departmentName,
      total: stats.total,
      byIntent: stats.byIntent,
      percentageByIntent,
      suspiciousScore: stats.suspiciousScore,
    });
  }

  // 按可疑指数降序排序
  result.sort((a, b) => b.suspiciousScore - a.suspiciousScore);

  return result;
}

/**
 * 计算医生意图矩阵
 * @param modifications EMR修改记录列表
 * @param classifications 分类结果列表
 * @returns 每个医生的意图分布矩阵
 */
export function calculateDoctorIntentMatrix(
  modifications: EMRModification[],
  classifications: ClassificationResult[]
): DoctorIntentMatrix[] {
  // 建立映射
  const classMap = new Map<string, ClassificationResult>();
  for (const c of classifications) {
    classMap.set(c.modificationId, c);
  }

  // 按医生分组统计
  const doctorStats = new Map<string, {
    doctorName: string;
    departmentCode: string;
    departmentName: string;
    total: number;
    byIntent: Record<IntentType, number>;
    suspiciousScore: number;
  }>();

  for (const mod of modifications) {
    const classification = classMap.get(mod.id);
    if (!classification) continue;

    if (!doctorStats.has(mod.doctorId)) {
      doctorStats.set(mod.doctorId, {
        doctorName: mod.doctorName,
        departmentCode: mod.departmentCode,
        departmentName: mod.departmentName,
        total: 0,
        byIntent: intentArrayToRecord([]),
        suspiciousScore: 0,
      });
    }

    const stats = doctorStats.get(mod.doctorId)!;
    stats.total++;
    stats.byIntent[classification.intent]++;
    stats.suspiciousScore += calculateSingleScore(classification.intent, classification.confidence);
  }

  // 转换为数组
  const result: DoctorIntentMatrix[] = [];
  for (const [doctorId, stats] of doctorStats) {
    const percentageByIntent = intentArrayToRecord([]);
    for (const intent of Object.keys(stats.byIntent) as IntentType[]) {
      percentageByIntent[intent] = stats.total > 0
        ? (stats.byIntent[intent] / stats.total) * 100
        : 0;
    }

    result.push({
      doctorId,
      doctorName: stats.doctorName,
      departmentCode: stats.departmentCode,
      departmentName: stats.departmentName,
      total: stats.total,
      byIntent: stats.byIntent,
      percentageByIntent,
      suspiciousScore: stats.suspiciousScore,
    });
  }

  // 按可疑指数降序排序
  result.sort((a, b) => b.suspiciousScore - a.suspiciousScore);

  return result;
}

/**
 * 计算时间趋势分析（按天）
 */
function calculateDailyPattern(
  modifications: EMRModification[],
  classifications: ClassificationResult[]
): TemporalDataPoint[] {
  const classMap = new Map<string, ClassificationResult>();
  for (const c of classifications) {
    classMap.set(c.modificationId, c);
  }

  // 按日期分组
  const dailyStats = new Map<string, {
    total: number;
    byIntent: Record<IntentType, number>;
  }>();

  for (const mod of modifications) {
    const classification = classMap.get(mod.id);
    if (!classification) continue;

    // 提取日期部分
    const dateStr = mod.modifyTime.split(' ')[0]; // YYYY-MM-DD

    if (!dailyStats.has(dateStr)) {
      dailyStats.set(dateStr, {
        total: 0,
        byIntent: intentArrayToRecord([]),
      });
    }

    const stats = dailyStats.get(dateStr)!;
    stats.total++;
    stats.byIntent[classification.intent]++;
  }

  // 转换为数组并排序
  const result: TemporalDataPoint[] = [];
  for (const [date, stats] of dailyStats) {
    const suspiciousCount =
      stats.byIntent[IntentType.SUSPICIOUS_CONCEALMENT] +
      stats.byIntent[IntentType.UNCLEAR];
    const suspiciousRatio = stats.total > 0 ? suspiciousCount / stats.total : 0;

    result.push({
      date,
      total: stats.total,
      byIntent: stats.byIntent,
      suspiciousRatio,
    });
  }

  result.sort((a, b) => a.date.localeCompare(b.date));
  return result;
}

/**
 * 计算时间趋势分析（按周）
 */
function calculateWeeklyPattern(
  modifications: EMRModification[],
  classifications: ClassificationResult[]
): TemporalDataPoint[] {
  const classMap = new Map<string, ClassificationResult>();
  for (const c of classifications) {
    classMap.set(c.modificationId, c);
  }

  // 按周分组
  const weeklyStats = new Map<string, {
    total: number;
    byIntent: Record<IntentType, number>;
  }>();

  for (const mod of modifications) {
    const classification = classMap.get(mod.id);
    if (!classification) continue;

    // 计算周数 (ISO week)
    const date = new Date(mod.modifyTime.split(' ')[0]);
    const year = date.getFullYear();
    const startOfYear = new Date(year, 0, 1);
    const days = Math.floor((date.getTime() - startOfYear.getTime()) / (24 * 60 * 60 * 1000));
    const weekNum = Math.ceil((days + startOfYear.getDay() + 1) / 7);
    const weekStr = `${year}-W${String(weekNum).padStart(2, '0')}`;

    if (!weeklyStats.has(weekStr)) {
      weeklyStats.set(weekStr, {
        total: 0,
        byIntent: intentArrayToRecord([]),
      });
    }

    const stats = weeklyStats.get(weekStr)!;
    stats.total++;
    stats.byIntent[classification.intent]++;
  }

  // 转换为数组并排序
  const result: TemporalDataPoint[] = [];
  for (const [week, stats] of weeklyStats) {
    const suspiciousCount =
      stats.byIntent[IntentType.SUSPICIOUS_CONCEALMENT] +
      stats.byIntent[IntentType.UNCLEAR];
    const suspiciousRatio = stats.total > 0 ? suspiciousCount / stats.total : 0;

    result.push({
      week,
      date: week,
      total: stats.total,
      byIntent: stats.byIntent,
      suspiciousRatio,
    });
  }

  result.sort((a, b) => a.date.localeCompare(b.date));
  return result;
}

/**
 * 计算时间趋势分析
 * @param modifications EMR修改记录列表
 * @param classifications 分类结果列表
 * @param period 时间周期 ('daily' | 'weekly')
 * @returns 时间趋势分析结果
 */
export function calculateTemporalPattern(
  modifications: EMRModification[],
  classifications: ClassificationResult[],
  period: 'daily' | 'weekly' = 'daily'
): TemporalPattern {
  const dataPoints = period === 'daily'
    ? calculateDailyPattern(modifications, classifications)
    : calculateWeeklyPattern(modifications, classifications);

  // 计算整体趋势
  let overallTrend: 'increasing' | 'decreasing' | 'stable' = 'stable';
  let suspiciousTrend: 'increasing' | 'decreasing' | 'stable' = 'stable';

  if (dataPoints.length >= 3) {
    // 比较前半和后半的平均值
    const mid = Math.floor(dataPoints.length / 2);
    const firstHalf = dataPoints.slice(0, mid);
    const secondHalf = dataPoints.slice(mid);

    const firstAvg = firstHalf.reduce((sum, p) => sum + p.total, 0) / firstHalf.length;
    const secondAvg = secondHalf.reduce((sum, p) => sum + p.total, 0) / secondHalf.length;

    if (secondAvg > firstAvg * 1.2) {
      overallTrend = 'increasing';
    } else if (secondAvg < firstAvg * 0.8) {
      overallTrend = 'decreasing';
    }

    const firstSuspAvg = firstHalf.reduce((sum, p) => sum + p.suspiciousRatio, 0) / firstHalf.length;
    const secondSuspAvg = secondHalf.reduce((sum, p) => sum + p.suspiciousRatio, 0) / secondHalf.length;

    if (secondSuspAvg > firstSuspAvg * 1.3) {
      suspiciousTrend = 'increasing';
    } else if (secondSuspAvg < firstSuspAvg * 0.7) {
      suspiciousTrend = 'decreasing';
    }
  }

  // 找到峰值
  let peakDate: string | undefined;
  let peakSuspiciousRatio = 0;

  for (const point of dataPoints) {
    if (point.suspiciousRatio > peakSuspiciousRatio) {
      peakSuspiciousRatio = point.suspiciousRatio;
      peakDate = point.date;
    }
  }

  return {
    period,
    dataPoints,
    overallTrend,
    suspiciousTrend,
    peakDate,
    peakSuspiciousRatio,
  };
}

/**
 * 计算单个医生的可疑指数
 * @param doctorId 医生工号
 * @param modifications EMR修改记录列表
 * @param classifications 分类结果列表
 * @returns 可疑指数（越高表示越可疑）
 */
export function calculateSuspiciousScore(
  doctorId: string,
  modifications: EMRModification[],
  classifications: ClassificationResult[]
): number {
  const classMap = new Map<string, ClassificationResult>();
  for (const c of classifications) {
    classMap.set(c.modificationId, c);
  }

  const doctorMods = modifications.filter(m => m.doctorId === doctorId);
  let totalScore = 0;

  for (const mod of doctorMods) {
    const classification = classMap.get(mod.id);
    if (!classification) continue;
    totalScore += calculateSingleScore(classification.intent, classification.confidence);
  }

  return totalScore;
}

/**
 * 获取可疑指数最高的N个医生
 * @param n 获取数量
 * @param modifications EMR修改记录列表
 * @param classifications 分类结果列表
 * @returns 可疑医生列表（按可疑指数降序）
 */
export function getTopSuspiciousDoctors(
  n: number,
  modifications: EMRModification[],
  classifications: ClassificationResult[]
): DoctorIntentMatrix[] {
  const matrices = calculateDoctorIntentMatrix(modifications, classifications);
  return matrices.slice(0, n);
}

/**
 * 获取指定科室的统计摘要
 * @param departmentCode 科室编码
 * @param modifications EMR修改记录列表
 * @param classifications 分类结果列表
 * @returns 科室统计摘要
 */
export function getDepartmentSummary(
  departmentCode: string,
  modifications: EMRModification[],
  classifications: ClassificationResult[]
): DepartmentSummary | null {
  // 筛选本科室的数据
  const deptMods = modifications.filter(m => m.departmentCode === departmentCode);
  if (deptMods.length === 0) return null;

  const classMap = new Map<string, ClassificationResult>();
  for (const c of classifications) {
    classMap.set(c.modificationId, c);
  }

  // 基本统计
  const deptName = deptMods[0].departmentName;
  const intentDistribution = intentArrayToRecord([]);

  for (const mod of deptMods) {
    const classification = classMap.get(mod.id);
    if (!classification) continue;
    intentDistribution[classification.intent]++;
  }

  // 可疑指数
  const totalModifications = deptMods.length;
  let suspiciousScore = 0;
  for (const mod of deptMods) {
    const classification = classMap.get(mod.id);
    if (!classification) continue;
    suspiciousScore += calculateSingleScore(classification.intent, classification.confidence);
  }

  // 计算科室排名
  const allDeptDist = calculateDepartmentDistribution(modifications, classifications);
  const deptRank = allDeptDist.findIndex(d => d.departmentCode === departmentCode) + 1;

  // 获取本科室的可疑医生
  const deptDoctorMatrices = calculateDoctorIntentMatrix(deptMods, classifications);
  const topSuspiciousDoctors = deptDoctorMatrices
    .slice(0, 3)
    .map(d => ({
      doctorId: d.doctorId,
      doctorName: d.doctorName,
      suspiciousScore: d.suspiciousScore,
      suspiciousCount: d.byIntent[IntentType.SUSPICIOUS_CONCEALMENT] + d.byIntent[IntentType.UNCLEAR],
    }));

  // 生成建议
  let recommendation = '';
  const suspiciousCount = intentDistribution[IntentType.SUSPICIOUS_CONCEALMENT] +
    intentDistribution[IntentType.UNCLEAR];
  const suspiciousRatio = totalModifications > 0 ? suspiciousCount / totalModifications : 0;

  if (suspiciousRatio > 0.2) {
    recommendation = '该科室可疑修改比例偏高，建议质控科重点关注并审查相关修改记录。';
  } else if (suspiciousRatio > 0.1) {
    recommendation = '该科室存在一定比例的可疑修改，建议适当关注。';
  } else {
    recommendation = '该科室修改记录整体正常，未发现明显异常模式。';
  }

  // 计算趋势（与整体相比）
  const overallPattern = calculateTemporalPattern(modifications, classifications);
  const deptPattern = calculateTemporalPattern(deptMods, classifications);

  let trend: 'increasing' | 'decreasing' | 'stable' = 'stable';
  if (deptPattern.dataPoints.length >= 2 && overallPattern.dataPoints.length >= 2) {
    const overallSuspTrend = overallPattern.suspiciousTrend;
    const deptSuspTrend = deptPattern.suspiciousTrend;
    if (deptSuspTrend !== overallSuspTrend) {
      trend = deptSuspTrend;
    }
  }

  return {
    departmentCode,
    departmentName: deptName,
    totalModifications,
    intentDistribution,
    suspiciousScore,
    suspiciousRank: deptRank,
    topSuspiciousDoctors,
    trend,
    recommendation,
  };
}

/**
 * 生成完整的统计报告
 */
export function generateStatistics(
  modifications: EMRModification[],
  classifications: ClassificationResult[]
): StatisticsResult {
  return {
    totalModifications: modifications.length,
    overallIntentDistribution: calculateIntentDistribution(classifications),
    departmentDistributions: calculateDepartmentDistribution(modifications, classifications),
    doctorMatrices: calculateDoctorIntentMatrix(modifications, classifications),
    temporalPattern: calculateTemporalPattern(modifications, classifications),
    generatedAt: new Date().toISOString(),
  };
}

export default {
  calculateIntentDistribution,
  calculateDepartmentDistribution,
  calculateDoctorIntentMatrix,
  calculateTemporalPattern,
  calculateSuspiciousScore,
  getTopSuspiciousDoctors,
  getDepartmentSummary,
  generateStatistics,
  INTENT_LABELS,
};
