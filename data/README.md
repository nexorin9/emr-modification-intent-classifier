# 数据文件说明

本目录包含病历修改意图智能分类器的示例数据文件。

## 文件列表

### departments.json
科室编码对照表，包含10个科室：

| 编码 | 名称 |
|------|------|
| NEURO | 神经内科 |
| CARDIO | 心血管内科 |
| GI | 消化内科 |
| RESPIRO | 呼吸内科 |
| ORTHO | 骨科 |
| SURG | 普外科 |
| URO | 泌尿外科 |
| GYN | 妇产科 |
| PEDIA | 儿科 |
| ICU | 重症医学科 |

### doctors.json
医生工号-姓名映射，包含20名医生：

| 工号 | 姓名 |
|------|------|
| D001 | 张明 |
| D002 | 李华 |
| D003 | 王芳 |
| D004 | 刘强 |
| D005 | 陈静 |
| D006 | 赵伟 |
| D007 | 孙丽 |
| D008 | 周杰 |
| D009 | 吴敏 |
| D010 | 郑涛 |
| D011 | 王磊 |
| D012 | 李娜 |
| D013 | 刘洋 |
| D014 | 陈鹏 |
| D015 | 杨雪 |
| D016 | 赵雷 |
| D017 | 孙颖 |
| D018 | 周浩 |
| D019 | 吴晓 |
| D020 | 郑璇 |

### sample_modifications.json / mock_emr_modifications.json
EMR修改记录数据，包含以下字段：

| 字段 | 类型 | 说明 |
|------|------|------|
| id | string | 记录唯一标识，格式：MOD_{timestamp}_{随机字符} |
| patientId | string | 患者ID，格式：P{5位数字} |
| departmentCode | string | 科室编码，见departments.json |
| departmentName | string | 科室名称 |
| doctorId | string | 医生工号，见doctors.json |
| doctorName | string | 医生姓名 |
| modifyTime | string | 修改时间，格式：YYYY-MM-DD HH:mm:ss |
| oldText | string | 修改前文本内容 |
| newText | string | 修改后文本内容 |
| modificationType | string | 修改类型：BENIGN_ADDITION（善意补充）、NEUTRAL_CORRECTION（中性修正）、SUSPICIOUS_CONCEALMENT（可疑掩盖） |
| recordType | string | 病程记录类型（入院记录、首次病程记录、日常病程记录等） |

### 数据分布

- **sample_modifications.json**: 200条记录，善意60%，中性25%，可疑15%
- **mock_emr_modifications.json**: 100条记录，善意60%，中性25%，可疑15%

## 修改类型说明

### 善意补充 (BENIGN_ADDITION)
对病历内容进行合理的补充，如：
- 补充入院时间漏填
- 补充体格检查内容
- 修正笔误
- 完善诊断依据

### 中性修正 (NEUTRAL_CORRECTION)
格式和规范性的调整，不影响临床意义，如：
- 全角/半角符号转换
- 缩写规范化
- 文字表达优化
- 时间格式统一

### 可疑掩盖 (SUSPICIOUS_CONCEALMENT)
可能存在问题的修改，需重点关注，如：
- 删除关键症状描述
- 修改诊断时间
- 删除过敏史记录
- 篡改检验数值
- 修改诊断以规避审核

## 使用示例

```typescript
import * as fs from 'fs-extra';
import path from 'path';

// 读取示例数据
const modifications = await fs.readJson(
  path.join(__dirname, 'sample_modifications.json')
);

// 读取科室对照表
const departments = await fs.readJson(
  path.join(__dirname, 'departments.json')
);

// 读取医生映射
const doctors = await fs.readJson(
  path.join(__dirname, 'doctors.json')
);
```

## 注意事项

1. 数据为模拟生成，仅供测试和演示使用
2. 患者ID和医生姓名仅用于测试，在报告中会进行脱敏处理
3. 修改类型（modificationType）字段用于训练和验证分类模型
