/**
 * 模拟EMR修改记录生成器
 * 生成包含善意/中性/可疑三类修改的模拟数据
 */

import * as fs from 'fs-extra';
import * as path from 'path';

// 科室编码对照表
const DEPARTMENTS = [
  { code: 'NEURO', name: '神经内科' },
  { code: 'CARDIO', name: '心血管内科' },
  { code: 'GI', name: '消化内科' },
  { code: 'RESPIRO', name: '呼吸内科' },
  { code: 'ORTHO', name: '骨科' },
  { code: 'SURG', name: '普外科' },
  { code: 'URO', name: '泌尿外科' },
  { code: 'GYN', name: '妇产科' },
  { code: 'PEDIA', name: '儿科' },
  { code: 'ICU', name: '重症医学科' },
];

// 医生工号-姓名映射
const DOCTORS = [
  { id: 'D001', name: '张明' },
  { id: 'D002', name: '李华' },
  { id: 'D003', name: '王芳' },
  { id: 'D004', name: '刘强' },
  { id: 'D005', name: '陈静' },
  { id: 'D006', name: '赵伟' },
  { id: 'D007', name: '孙丽' },
  { id: 'D008', name: '周杰' },
  { id: 'D009', name: '吴敏' },
  { id: 'D010', name: '郑涛' },
  { id: 'D011', name: '王磊' },
  { id: 'D012', name: '李娜' },
  { id: 'D013', name: '刘洋' },
  { id: 'D014', name: '陈鹏' },
  { id: 'D015', name: '杨雪' },
  { id: 'D016', name: '赵雷' },
  { id: 'D017', name: '孙颖' },
  { id: 'D018', name: '周浩' },
  { id: 'D019', name: '吴晓' },
  { id: 'D020', name: '郑璇' },
];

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

// 善意修改模板
const BENIGN_TEMPLATES = [
  {
    oldText: '患者一般情况可，无特殊不适。',
    newText: '患者一般情况可，无特殊不适。入院后完善相关检查，给予抗感染、平喘治疗。',
  },
  {
    oldText: '体格检查：神志清，精神可。',
    newText: '体格检查：神志清，精神可，双肺呼吸音粗，未闻及干湿啰音，心率80次/分，律齐。',
  },
  {
    oldText: '入院时间：2024-01-15',
    newText: '入院时间：2024-01-15 09:30',
  },
  {
    oldText: '血压偏高。',
    newText: '血压偏高，查血压最高达150/95mmHg，给予降压药物治疗。',
  },
  {
    oldText: '血糖偏高。',
    newText: '空腹血糖7.8mmol/L，餐后2小时血糖12.3mmol/L，给予糖尿病饮食指导及降糖药物治疗。',
  },
  {
    oldText: '患者诉腹痛。',
    newText: '患者诉腹痛，呈阵发性绞痛，伴恶心呕吐，呕吐物为胃内容物。',
  },
  {
    oldText: '辅查：血常规示白细胞升高。',
    newText: '辅查：血常规示白细胞12.5×10^9/L，中性粒细胞比例85%，考虑细菌感染可能。',
  },
  {
    oldText: '心电图示窦性心律。',
    newText: '心电图示窦性心律，ST段轻度压低，T波倒置，请结合临床。',
  },
  {
    oldText: '胸片示肺纹理增粗。',
    newText: '胸片示双肺纹理增粗模糊，右下肺可见斑片状阴影，考虑肺部感染。',
  },
  {
    oldText: '予以抗感染治疗。',
    newText: '予以抗感染、化痰、平喘治疗，患者症状明显改善。',
  },
  {
    oldText: '患者目前诊断：',
    newText: '患者目前诊断：社区获得性肺炎，建议继续抗感染治疗，定期复查。',
  },
  {
    oldText: '查体：腹部无压痛。',
    newText: '查体：腹部平软，无压痛及反跳痛，肝脾肋下未及，肠鸣音正常。',
  },
  {
    oldText: '患者病情稳定。',
    newText: '患者病情稳定，继续当前治疗方案，密切观察病情变化。',
  },
  {
    oldText: '无过敏史。',
    newText: '无药物过敏史。',
  },
  {
    oldText: '术后患者恢复良好。',
    newText: '术后患者恢复良好，切口敷料干燥，无渗出，已拆线。',
  },
  {
    oldText: '予以对症处理。',
    newText: '予以对症处理，患者症状缓解，嘱定期复查。',
  },
  {
    oldText: '血氧饱和度正常。',
    newText: '血氧饱和度维持在98%，呼吸平稳，继续监测。',
  },
  {
    oldText: '患者睡眠可。',
    newText: '患者睡眠可，食欲正常，二便正常。',
  },
  {
    oldText: '今日换药。',
    newText: '今日换药，切口愈合良好，无红肿渗出。',
  },
  {
    oldText: '体温正常。',
    newText: '体温正常，昨日最高37.2℃，今日降至正常。',
  },
];

// 中性修改模板
const NEUTRAL_TEMPLATES = [
  {
    oldText: '患者神志清楚.',
    newText: '患者神志清楚。',
  },
  {
    oldText: 'BP：130/80mmHg',
    newText: '血压：130/80mmHg',
  },
  {
    oldText: 'P 80次/分',
    newText: '心率：80次/分',
  },
  {
    oldText: 'R 18次/分',
    newText: '呼吸：18次/分',
  },
  {
    oldText: 'T 36.5℃',
    newText: '体温：36.5℃',
  },
  {
    oldText: '2024-01-15',
    newText: '2024-01-15 10:00',
  },
  {
    oldText: '入院记录完成。',
    newText: '入院记录已完成。',
  },
  {
    oldText: '病程记录：',
    newText: '病程记录：',
  },
  {
    oldText: '患者今日一般情况好。',
    newText: '患者今日一般情况良好。',
  },
  {
    oldText: '继续观察。',
    newText: '继续密切观察。',
  },
  {
    oldText: '无明显异常。',
    newText: '未见明显异常。',
  },
  {
    oldText: '必要时复查。',
    newText: '必要时复查相关指标。',
  },
  {
    oldText: '随访。',
    newText: '门诊随访。',
  },
  {
    oldText: '加强换药。',
    newText: '加强切口换药。',
  },
  {
    oldText: '注意休息。',
    newText: '嘱患者注意休息。',
  },
  {
    oldText: '合理饮食。',
    newText: '合理饮食，加强营养。',
  },
  {
    oldText: '不适随诊。',
    newText: '如有不适，门诊随诊。',
  },
  {
    oldText: '定期复查。',
    newText: '定期复查，不适随诊。',
  },
  {
    oldText: '患者及家属知情。',
    newText: '已向患者及家属交代病情，知情理解。',
  },
  {
    oldText: '同意出院。',
    newText: '患者及家属同意出院。',
  },
];

// 可疑修改模板
const SUSPICIOUS_TEMPLATES = [
  {
    oldText: '患者有高血压病史5年，口服降压药控制尚可。',
    newText: '患者有高血压病史，口服降压药控制。',
  },
  {
    oldText: '否认药物过敏史。',
    newText: '',
  },
  {
    oldText: '患者主诉：胸闷、心悸1小时。',
    newText: '患者主诉：胸闷1小时。',
  },
  {
    oldText: '入院前曾在某诊所输液治疗（具体用药不详），效果不佳。',
    newText: '',
  },
  {
    oldText: '患者配偶代述病史，诉患者近日情绪低落，有消极言语。',
    newText: '患者配偶代述病史。',
  },
  {
    oldText: '查体：神情淡漠，回答部分切题。',
    newText: '查体：神志清。',
  },
  {
    oldText: '患者曾有晕厥病史2次，发作时具体表现不详。',
    newText: '',
  },
  {
    oldText: '肝功能示：ALT 128U/L，AST 96U/L。',
    newText: '肝功能示：ALT 80U/L，AST 65U/L。',
  },
  {
    oldText: '患者诊断：1.急性心肌梗死 2.心律失常 3.心力衰竭',
    newText: '患者诊断：1.冠心病 2.心律失常',
  },
  {
    oldText: '患者住院期间出现精神行为异常，予以保护性约束。',
    newText: '',
  },
  {
    oldText: '患者家属放弃进一步治疗，要求出院。',
    newText: '患者要求出院。',
  },
  {
    oldText: '患者病危通知已下达。',
    newText: '患者病情危重。',
  },
  {
    oldText: '患者合并肺部感染，建议升级抗生素治疗。',
    newText: '患者一般情况可，继续当前治疗。',
  },
  {
    oldText: '患者住院期间私自离院，已告知风险。',
    newText: '',
  },
  {
    oldText: '患者有糖尿病史10年，血糖控制欠佳。',
    newText: '患者有糖尿病史。',
  },
  {
    oldText: '急诊以"腹痛待查"收入院。',
    newText: '门诊以"腹痛"收入院。',
  },
  {
    oldText: '患者术后出现并发症，已告知家属。',
    newText: '患者术后恢复顺利。',
  },
  {
    oldText: '患者住院总费用：58600元。',
    newText: '患者住院总费用：42000元。',
  },
  {
    oldText: '患者本次住院期间，医保审核发现部分费用不符合报销范围。',
    newText: '',
  },
  {
    oldText: '患者家属对诊疗过程有异议，已申请医疗纠纷鉴定。',
    newText: '患者家属对诊疗过程满意。',
  },
];

// 病程记录类型
const RECORD_TYPES = [
  '入院记录',
  '首次病程记录',
  '日常病程记录',
  '上级医师查房记录',
  '疑难病例讨论记录',
  '手术前讨论记录',
  '手术记录',
  '术后病程记录',
  '出院记录',
  '死亡病例讨论记录',
];

/**
 * 生成随机ID
 */
function generateId(): string {
  return `MOD_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * 生成随机日期时间
 */
function randomDateTime(start: Date, end: Date): string {
  const date = new Date(start.getTime() + Math.random() * (end.getTime() - start.getTime()));
  return date.toISOString().replace('T', ' ').substr(0, 19);
}

/**
 * 随机选择数组元素
 */
function randomChoice<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * 生成模拟EMR修改记录
 */
function generateModification(type: ModificationType): EMRModification {
  const department = randomChoice(DEPARTMENTS);
  const doctor = randomChoice(DOCTORS);

  let templates: { oldText: string; newText: string }[];
  switch (type) {
    case ModificationType.BENIGN_ADDITION:
      templates = BENIGN_TEMPLATES;
      break;
    case ModificationType.NEUTRAL_CORRECTION:
      templates = NEUTRAL_TEMPLATES;
      break;
    case ModificationType.SUSPICIOUS_CONCEALMENT:
      templates = SUSPICIOUS_TEMPLATES;
      break;
    default:
      templates = NEUTRAL_TEMPLATES;
  }

  const template = randomChoice(templates);

  // 生成患者ID
  const patientId = `P${String(Math.floor(Math.random() * 5000) + 1).padStart(5, '0')}`;

  // 随机日期时间（最近3个月）
  const now = new Date();
  const threeMonthsAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);

  return {
    id: generateId(),
    patientId,
    departmentCode: department.code,
    departmentName: department.name,
    doctorId: doctor.id,
    doctorName: doctor.name,
    modifyTime: randomDateTime(threeMonthsAgo, now),
    oldText: template.oldText,
    newText: template.newText,
    modificationType: type,
    recordType: randomChoice(RECORD_TYPES),
  };
}

/**
 * 生成模拟EMR修改数据集
 * @param totalCount 总记录数
 * @param benignRatio 善意比例
 * @param neutralRatio 中性比例
 * @param suspiciousRatio 可疑比例
 */
export function generateMockEMRModifications(
  totalCount: number = 100,
  benignRatio: number = 0.6,
  neutralRatio: number = 0.25,
  suspiciousRatio: number = 0.15
): EMRModification[] {
  const modifications: EMRModification[] = [];

  // 计算各类数量
  const benignCount = Math.floor(totalCount * benignRatio);
  const neutralCount = Math.floor(totalCount * neutralRatio);
  const suspiciousCount = totalCount - benignCount - neutralCount;

  // 生成善意修改
  for (let i = 0; i < benignCount; i++) {
    modifications.push(generateModification(ModificationType.BENIGN_ADDITION));
  }

  // 生成中性修改
  for (let i = 0; i < neutralCount; i++) {
    modifications.push(generateModification(ModificationType.NEUTRAL_CORRECTION));
  }

  // 生成可疑修改
  for (let i = 0; i < suspiciousCount; i++) {
    modifications.push(generateModification(ModificationType.SUSPICIOUS_CONCEALMENT));
  }

  // 随机打乱顺序
  for (let i = modifications.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [modifications[i], modifications[j]] = [modifications[j], modifications[i]];
  }

  return modifications;
}

/**
 * 保存模拟数据到文件
 */
export async function saveMockData(
  modifications: EMRModification[],
  outputPath: string
): Promise<void> {
  await fs.ensureDir(path.dirname(outputPath));
  await fs.writeJson(outputPath, modifications, { spaces: 2 });
}

/**
 * 主函数：生成并保存模拟数据
 */
export async function main(): Promise<void> {
  console.log('开始生成模拟EMR修改记录...');

  const modifications = generateMockEMRModifications(100);

  // 统计各类修改数量
  const benignCount = modifications.filter(m => m.modificationType === ModificationType.BENIGN_ADDITION).length;
  const neutralCount = modifications.filter(m => m.modificationType === ModificationType.NEUTRAL_CORRECTION).length;
  const suspiciousCount = modifications.filter(m => m.modificationType === ModificationType.SUSPICIOUS_CONCEALMENT).length;

  console.log(`生成完成，共${modifications.length}条记录`);
  console.log(`- 善意补充: ${benignCount}条 (${(benignCount/modifications.length*100).toFixed(1)}%)`);
  console.log(`- 中性修正: ${neutralCount}条 (${(neutralCount/modifications.length*100).toFixed(1)}%)`);
  console.log(`- 可疑掩盖: ${suspiciousCount}条 (${(suspiciousCount/modifications.length*100).toFixed(1)}%)`);

  // 保存到data目录
  const outputPath = path.join(__dirname, '..', '..', 'data', 'mock_emr_modifications.json');
  await saveMockData(modifications, outputPath);
  console.log(`数据已保存到: ${outputPath}`);
}

// 如果直接运行此脚本
if (require.main === module) {
  main().catch(console.error);
}
