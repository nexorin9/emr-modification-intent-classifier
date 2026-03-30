/**
 * 数据验证模块
 * 验证EMR修改记录格式，确保数据完整性
 */

import { EMRModification, EMRModificationInput, ModificationType } from '../types/modification';

// 科室编码白名单
const VALID_DEPARTMENT_CODES = [
  'NEURO', 'CARDIO', 'GI', 'RESPIRO', 'ORTHO',
  'SURG', 'URO', 'GYN', 'PEDIA', 'ICU'
];

// 病历记录类型白名单
const VALID_RECORD_TYPES = [
  '入院记录', '首次病程记录', '日常病程记录', '上级医师查房记录',
  '疑难病例讨论记录', '手术前讨论记录', '手术记录', '术后病程记录',
  '出院记录', '死亡病例讨论记录'
];

// 验证错误结构
export interface ValidationError {
  field: string;
  message: string;
  value?: unknown;
}

// 单条记录验证结果
export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  record?: EMRModification;
}

/**
 * 验证单条EMR修改记录
 */
export function validateModificationRecord(
  record: EMRModificationInput
): ValidationResult {
  const errors: ValidationError[] = [];

  // 检查必填字段
  if (!record.id || typeof record.id !== 'string') {
    errors.push({ field: 'id', message: '缺少或无效的记录ID', value: record.id });
  }

  if (!record.patientId || typeof record.patientId !== 'string') {
    errors.push({ field: 'patientId', message: '缺少或无效的患者ID', value: record.patientId });
  }

  if (!record.departmentCode || typeof record.departmentCode !== 'string') {
    errors.push({ field: 'departmentCode', message: '缺少或无效的科室编码', value: record.departmentCode });
  } else if (!VALID_DEPARTMENT_CODES.includes(record.departmentCode)) {
    errors.push({
      field: 'departmentCode',
      message: `未知科室编码: ${record.departmentCode}`,
      value: record.departmentCode
    });
  }

  if (!record.doctorId || typeof record.doctorId !== 'string') {
    errors.push({ field: 'doctorId', message: '缺少或无效的医生工号', value: record.doctorId });
  }

  if (!record.modifyTime || typeof record.modifyTime !== 'string') {
    errors.push({ field: 'modifyTime', message: '缺少或无效的修改时间', value: record.modifyTime });
  } else {
    // 验证日期格式
    const dateRegex = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2})?$/;
    if (!dateRegex.test(record.modifyTime)) {
      errors.push({
        field: 'modifyTime',
        message: '时间格式不正确，应为 YYYY-MM-DD 或 YYYY-MM-DD HH:mm:ss',
        value: record.modifyTime
      });
    }
  }

  // oldText 和 newText 可以为空字符串，但不能是 undefined/null
  if (record.oldText === undefined || record.oldText === null) {
    errors.push({ field: 'oldText', message: '缺少旧文本内容', value: record.oldText });
  }

  if (record.newText === undefined || record.newText === null) {
    errors.push({ field: 'newText', message: '缺少新文本内容', value: record.newText });
  }

  // 验证修改类型
  if (!record.modificationType) {
    errors.push({ field: 'modificationType', message: '缺少修改类型', value: record.modificationType });
  } else if (!Object.values(ModificationType).includes(record.modificationType)) {
    errors.push({
      field: 'modificationType',
      message: `无效的修改类型: ${record.modificationType}`,
      value: record.modificationType
    });
  }

  // 验证记录类型（如果提供）
  if (record.recordType && !VALID_RECORD_TYPES.includes(record.recordType)) {
    errors.push({
      field: 'recordType',
      message: `未知的记录类型: ${record.recordType}`,
      value: record.recordType
    });
  }

  // 文本长度检查（防止异常数据）
  if (record.oldText && record.oldText.length > 50000) {
    errors.push({ field: 'oldText', message: '旧文本内容过长（超过50000字符）', value: record.oldText.length });
  }

  if (record.newText && record.newText.length > 50000) {
    errors.push({ field: 'newText', message: '新文本内容过长（超过50000字符）', value: record.newText.length });
  }

  return {
    valid: errors.length === 0,
    errors,
    record: errors.length === 0 ? record as EMRModification : undefined,
  };
}

/**
 * 验证EMR修改记录列表
 */
export function validateModificationList(
  records: EMRModificationInput[]
): {
  valid: boolean;
  totalCount: number;
  validCount: number;
  invalidCount: number;
  errors: Array<{ recordIndex: number; recordId?: string; errors: ValidationError[] }>;
  validRecords: EMRModification[];
} {
  const errors: Array<{ recordIndex: number; recordId?: string; errors: ValidationError[] }> = [];
  const validRecords: EMRModification[] = [];

  if (!Array.isArray(records)) {
    return {
      valid: false,
      totalCount: 0,
      validCount: 0,
      invalidCount: 0,
      errors: [{ recordIndex: -1, errors: [{ field: 'data', message: '数据格式错误：期望数组' }] }],
      validRecords: [],
    };
  }

  if (records.length === 0) {
    return {
      valid: false,
      totalCount: 0,
      validCount: 0,
      invalidCount: 0,
      errors: [{ recordIndex: -1, errors: [{ field: 'data', message: '数据为空' }] }],
      validRecords: [],
    };
  }

  // 检查是否有重复ID
  const idSet = new Set<string>();
  const duplicateIds: string[] = [];

  records.forEach((record, index) => {
    const result = validateModificationRecord(record);

    if (result.valid && result.record) {
      // 检查重复ID
      if (result.record.id) {
        if (idSet.has(result.record.id)) {
          duplicateIds.push(result.record.id);
        } else {
          idSet.add(result.record.id);
        }
      }
      validRecords.push(result.record);
    } else {
      errors.push({
        recordIndex: index,
        recordId: record.id as string,
        errors: result.errors,
      });
    }
  });

  // 如果有重复ID，添加到错误列表
  if (duplicateIds.length > 0) {
    errors.push({
      recordIndex: -1,
      errors: [{
        field: 'id',
        message: `发现重复记录ID: ${duplicateIds.join(', ')}`,
        value: duplicateIds,
      }]
    });
  }

  return {
    valid: errors.length === 0,
    totalCount: records.length,
    validCount: validRecords.length,
    invalidCount: errors.length > 0 ? records.length - validRecords.length : 0,
    errors,
    validRecords,
  };
}

/**
 * 验证CSV格式内容
 */
export function validateCSVFormat(content: string): {
  valid: boolean;
  error?: string;
  rowCount: number;
  headers?: string[];
} {
  if (!content || typeof content !== 'string') {
    return { valid: false, error: 'CSV内容为空或无效', rowCount: 0 };
  }

  const lines = content.trim().split('\n');

  if (lines.length < 2) {
    return { valid: false, error: 'CSV内容不足两行（需要表头和数据）', rowCount: 0 };
  }

  // 检查表头
  const headerLine = lines[0];
  const headers = headerLine.split(',').map(h => h.trim().replace(/^["']|["']$/g, ''));

  // 必需的列
  const requiredHeaders = ['修改ID', '患者ID', '科室', '医生', '修改时间', '意图类型', '置信度', '分类理由'];
  const missingHeaders = requiredHeaders.filter(required =>
    !headers.some(h => h.includes(required) || required.includes(h))
  );

  if (missingHeaders.length > 0) {
    return {
      valid: false,
      error: `CSV表头缺少必需列: ${missingHeaders.join(', ')}`,
      rowCount: 0,
      headers,
    };
  }

  // 检查数据行数
  const dataRowCount = lines.length - 1;

  // 抽样检查数据行格式
  const sampleSize = Math.min(5, dataRowCount);
  for (let i = 1; i <= sampleSize; i++) {
    const row = lines[i];
    // 简单检查：确保每行有足够的列数
    const colCount = row.split(',').length;
    if (colCount < 3) {
      return {
        valid: false,
        error: `第 ${i + 1} 行数据列数不足`,
        rowCount: dataRowCount,
        headers,
      };
    }
  }

  return {
    valid: true,
    rowCount: dataRowCount,
    headers,
  };
}

/**
 * 文本脱敏处理
 * 将患者ID替换为 P001, P002 等序号
 * 将医生姓名替换为 医生A, 医生B 等代号
 */
export function sanitizeText(
  text: string,
  options: {
    patientIdMap?: Map<string, string>;
    doctorNameMap?: Map<string, string>;
    replacePatientId?: boolean;
    replaceDoctorName?: boolean;
  } = {}
): string {
  const {
    patientIdMap = new Map(),
    doctorNameMap = new Map(),
    replacePatientId = true,
    replaceDoctorName = true,
  } = options;

  let result = text;

  // 脱敏患者ID (P00001 -> P001)
  if (replacePatientId) {
    const patientIdPattern = /P\d{5,}/g;
    const matches = result.match(patientIdPattern);
    if (matches) {
      matches.forEach(id => {
        if (!patientIdMap.has(id)) {
          patientIdMap.set(id, `P${String(patientIdMap.size + 1).padStart(3, '0')}`);
        }
        result = result.replace(new RegExp(`\\b${id}\\b`, 'g'), patientIdMap.get(id)!);
      });
    }
  }

  // 脱敏医生姓名 (保留姓氏，替换名字)
  if (replaceDoctorName) {
    const chineseNamePattern = /([\u4e00-\u9fa5])[\u4e00-\u9fa5]{1,2}/g;
    result = result.replace(chineseNamePattern, (match, surname) => {
      return `${surname}医生`;
    });
  }

  // 移除敏感日期（保留年份）
  result = result.replace(/\d{4}-\d{2}-\d{2}/g, '****-**-**');
  result = result.replace(/\d{4}\/\d{2}\/\d{2}/g, '****/**/**');

  return result;
}

/**
 * 脱敏单条修改记录
 */
export function anonymizeModification(
  modification: EMRModification
): {
  anonymized: EMRModification;
  patientIdMap: Map<string, string>;
  doctorNameMap: Map<string, string>;
} {
  const patientIdMap = new Map<string, string>();
  const doctorNameMap = new Map<string, string>();

  // 脱敏患者ID
  if (!patientIdMap.has(modification.patientId)) {
    patientIdMap.set(modification.patientId, `P${String(patientIdMap.size + 1).padStart(3, '0')}`);
  }

  // 脱敏医生姓名 - 生成代号
  if (!doctorNameMap.has(modification.doctorName)) {
    const code = String.fromCharCode(65 + doctorNameMap.size); // A, B, C, ...
    doctorNameMap.set(modification.doctorName, `医生${code}`);
  }

  const anonymized: EMRModification = {
    ...modification,
    patientId: patientIdMap.get(modification.patientId)!,
    doctorName: doctorNameMap.get(modification.doctorName)!,
    oldText: sanitizeText(modification.oldText, { patientIdMap, doctorNameMap }),
    newText: sanitizeText(modification.newText, { patientIdMap, doctorNameMap }),
  };

  return { anonymized, patientIdMap, doctorNameMap };
}

/**
 * 批量脱敏修改记录
 */
export function anonymizeModificationList(
  modifications: EMRModification[]
): {
  anonymizedModifications: EMRModification[];
  patientIdMapping: Record<string, string>;
  doctorNameMapping: Record<string, string>;
} {
  const patientIdMap = new Map<string, string>();
  const doctorNameMap = new Map<string, string>();

  const anonymizedModifications = modifications.map(mod => {
    // 分配患者ID映射
    if (!patientIdMap.has(mod.patientId)) {
      patientIdMap.set(mod.patientId, `P${String(patientIdMap.size + 1).padStart(3, '0')}`);
    }

    // 分配医生姓名映射
    if (!doctorNameMap.has(mod.doctorName)) {
      const code = String.fromCharCode(65 + doctorNameMap.size);
      doctorNameMap.set(mod.doctorName, `医生${code}`);
    }

    return {
      ...mod,
      patientId: patientIdMap.get(mod.patientId)!,
      doctorName: doctorNameMap.get(mod.doctorName)!,
      oldText: sanitizeText(mod.oldText, { patientIdMap, doctorNameMap }),
      newText: sanitizeText(mod.newText, { patientIdMap, doctorNameMap }),
    };
  });

  return {
    anonymizedModifications,
    patientIdMapping: Object.fromEntries(patientIdMap),
    doctorNameMapping: Object.fromEntries(doctorNameMap),
  };
}
