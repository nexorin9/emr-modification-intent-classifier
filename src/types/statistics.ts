/**
 * 统计分析类型定义
 */

import { IntentType } from './intent';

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
  suspiciousRank: number;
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

// 统计请求选项
export interface StatisticsOptions {
  period?: 'daily' | 'weekly';
  minSuspiciousScore?: number;
  departmentFilter?: string[];
  doctorFilter?: string[];
  dateRange?: {
    start: string;
    end: string;
  };
}

// 统计摘要
export interface StatisticsSummary {
  totalModifications: number;
  totalDoctors: number;
  totalDepartments: number;
  overallSuspiciousRatio: number;
  topSuspiciousDepartment?: DepartmentIntentDistribution;
  topSuspiciousDoctor?: DoctorIntentMatrix;
}

// 导出全部 IntentType 相关类型
export { IntentType } from './intent';
