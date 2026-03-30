/**
 * 数据导出模块
 * 支持将分类结果导出为 CSV/JSON 格式
 */

import * as fs from 'fs-extra';
import { EMRModification } from '../utils/mockDataGenerator';
import { ClassificationResult } from './intentClassifier';
import { StatisticsResult } from './statistics';

/**
 * 导出结果为 JSON 格式
 * @param results 分类结果列表
 * @param statistics 统计结果
 * @param outputPath 输出文件路径
 */
export async function exportToJSON(
  results: ClassificationResult[],
  statistics: StatisticsResult,
  outputPath: string
): Promise<void> {
  const output: Record<string, unknown> = {
    statistics,
    classifications: results,
    exportedAt: new Date().toISOString(),
  };
  await fs.writeFile(outputPath, JSON.stringify(output, null, 2), 'utf-8');
}

/**
 * 导出结果为 CSV 格式
 * @param results 分类结果列表
 * @param modifications 原始修改记录列表
 * @param outputPath 输出文件路径
 */
export async function exportToCSV(
  results: ClassificationResult[],
  modifications: EMRModification[],
  outputPath: string
): Promise<void> {
  const headers = [
    '修改ID',
    '患者ID',
    '科室代码',
    '科室名称',
    '医生工号',
    '医生姓名',
    '修改时间',
    '记录类型',
    '意图类型',
    '置信度',
    '分类理由',
    '关键词',
    '修改前内容',
    '修改后内容',
  ];

  const modificationMap = new Map<string, EMRModification>();
  modifications.forEach(m => modificationMap.set(m.id, m));

  const rows = results.map(r => {
    const mod = modificationMap.get(r.modificationId);
    return [
      r.modificationId,
      mod?.patientId || '',
      mod?.departmentCode || '',
      mod?.departmentName || '',
      mod?.doctorId || '',
      mod?.doctorName || '',
      mod?.modifyTime || '',
      mod?.recordType || '',
      r.intent,
      r.confidence.toFixed(2),
      `"${r.reasoning.replace(/"/g, '""')}"`,
      `"${r.keywords.join(';')}"`,
      `"${(mod?.oldText || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`,
      `"${(mod?.newText || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`,
    ].join(',');
  });

  const content = [headers.join(','), ...rows].join('\n');
  // Add BOM for Excel compatibility
  await fs.writeFile(outputPath, '\ufeff' + content, 'utf-8');
}

/**
 * 生成导出文件名
 * @param format 导出格式 (csv 或 json)
 * @returns 带时间戳的文件名
 */
export function generateExportFilename(format: 'csv' | 'json'): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `emr_classifications_${timestamp}.${format}`;
}