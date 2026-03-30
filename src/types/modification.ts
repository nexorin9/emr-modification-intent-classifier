/**
 * EMR修改记录类型定义
 */

// 修改类型枚举
export enum ModificationType {
  BENIGN_ADDITION = 'BENIGN_ADDITION',      // 善意补充
  NEUTRAL_CORRECTION = 'NEUTRAL_CORRECTION', // 中性修正
  SUSPICIOUS_CONCEALMENT = 'SUSPICIOUS_CONCEALMENT', // 可疑掩盖
}

// EMR修改记录接口
export interface EMRModification {
  id: string;
  patientId: string;
  departmentCode: string;
  departmentName: string;
  doctorId: string;
  doctorName: string;
  modifyTime: string;
  oldText: string;
  newText: string;
  modificationType: ModificationType;
  recordType: string; // 病程记录、入院记录、出院记录等
}

// 科室信息
export interface Department {
  code: string;
  name: string;
}

// 医生信息
export interface Doctor {
  id: string;
  name: string;
}

// 输入数据格式（用于数据验证）
export interface EMRModificationInput {
  id?: string;
  patientId?: string;
  departmentCode?: string;
  departmentName?: string;
  doctorId?: string;
  doctorName?: string;
  modifyTime?: string;
  oldText?: string;
  newText?: string;
  modificationType?: ModificationType;
  recordType?: string;
}
