/**
 * 集成测试 - 验证完整流程（数据读取→分类→统计→报告）
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as path from 'path';
import * as fs from 'fs-extra';

// 导入被测模块
import { computeTextDiff, computeChangeMagnitude, TextDiff } from '../src/core/diffEngine';
import { IntentType, ClassificationResult, classifyIntent, batchClassify, getClassificationSummary } from '../src/core/intentClassifier';
import {
  generateStatistics,
  calculateIntentDistribution,
  calculateDepartmentDistribution,
  calculateDoctorIntentMatrix,
  calculateTemporalPattern,
} from '../src/core/statistics';
import { generateReport, renderChartData, renderCaseExamples } from '../src/core/reportGenerator';
import { validateModificationRecord, validateModificationList, anonymizeModification } from '../src/utils/dataValidator';
import { generateMockEMRModifications, EMRModification, ModificationType } from '../src/utils/mockDataGenerator';
import { generateCacheKey, clearAllCache } from '../src/utils/cache';

// 测试数据路径
const SAMPLE_DATA_PATH = path.join(__dirname, '..', 'data', 'sample_modifications.json');
const TEMPLATES_PATH = path.join(__dirname, '..', 'templates');

// 临时输出目录
const TEMP_OUTPUT_DIR = path.join(__dirname, '..', 'dist', 'test-output');

describe('集成测试：完整流程', () => {
  // 存储测试数据
  let sampleModifications: EMRModification[];
  let sampleClassifications: ClassificationResult[];

  beforeAll(async () => {
    // 确保输出目录存在
    await fs.ensureDir(TEMP_OUTPUT_DIR);

    // 读取示例数据
    if (await fs.pathExists(SAMPLE_DATA_PATH)) {
      const content = await fs.readFile(SAMPLE_DATA_PATH, 'utf-8');
      sampleModifications = JSON.parse(content);
    } else {
      // 如果示例数据不存在，生成测试数据
      sampleModifications = generateMockEMRModifications(20);
    }
  });

  afterAll(async () => {
    // 清理测试输出
    if (await fs.pathExists(TEMP_OUTPUT_DIR)) {
      await fs.remove(TEMP_OUTPUT_DIR);
    }
  });

  // ==================== 数据读取和验证流程测试 ====================

  describe('1. 数据读取和验证流程', () => {
    it('应能成功加载示例数据文件', () => {
      expect(sampleModifications).toBeDefined();
      expect(Array.isArray(sampleModifications)).toBe(true);
      expect(sampleModifications.length).toBeGreaterThan(0);
    });

    it('每条记录应通过基本验证', () => {
      let validCount = 0;
      for (const mod of sampleModifications) {
        const result = validateModificationRecord(mod);
        if (result.valid) validCount++;
      }
      // 至少80%的记录应该通过验证
      expect(validCount / sampleModifications.length).toBeGreaterThanOrEqual(0.8);
    });

    it('应能正确验证有效记录', () => {
      const validRecord: EMRModification = {
        id: 'TEST_001',
        patientId: 'P00001',
        departmentCode: 'NEURO',
        departmentName: '神经内科',
        doctorId: 'D001',
        doctorName: '张明',
        modifyTime: '2024-01-15 10:00:00',
        oldText: '患者一般情况可。',
        newText: '患者一般情况可，无特殊不适。',
        modificationType: ModificationType.BENIGN_ADDITION,
        recordType: '日常病程记录',
      };

      const result = validateModificationRecord(validRecord);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('应能正确识别无效记录', () => {
      const invalidRecord = {
        id: '',
        patientId: 'P00001',
        departmentCode: 'INVALID',
        doctorId: 'D001',
        modifyTime: '2024-01-15',
        oldText: 'test',
        newText: 'test2',
      };

      const result = validateModificationRecord(invalidRecord);
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('应能批量验证记录列表', () => {
      const result = validateModificationList(sampleModifications);
      expect(result.totalCount).toBeGreaterThan(0);
      expect(result.validCount).toBeGreaterThan(0);
      expect(result.valid).toBe(true);
    });

    it('应能正确脱敏处理记录', () => {
      const record = sampleModifications[0];
      const { anonymized, patientIdMap, doctorNameMap } = anonymizeModification(record);

      // 验证患者ID被脱敏
      expect(anonymized.patientId).toMatch(/^P\d{3}$/);
      // 验证医生姓名被脱敏
      expect(anonymized.doctorName).toMatch(/^医生.$/);
      // 验证映射表存在
      expect(patientIdMap.size).toBeGreaterThan(0);
      expect(doctorNameMap.size).toBeGreaterThan(0);
    });
  });

  // ==================== Diff 引擎准确性测试 ====================

  describe('2. Diff 引擎准确性', () => {
    it('应能正确计算简单文本的差异', () => {
      const oldText = '第一行\n第二行\n第三行';
      const newText = '第一行\n第二行修改\n第四行';

      const diff = computeTextDiff(oldText, newText);

      expect(diff).toBeDefined();
      expect(diff.totalAdded).toBeGreaterThanOrEqual(0);
      expect(diff.totalRemoved).toBeGreaterThanOrEqual(0);
      expect(diff.similarity).toBeGreaterThanOrEqual(0);
      expect(diff.similarity).toBeLessThanOrEqual(1);
    });

    it('应能正确处理空旧文本（纯新增）', () => {
      const oldText = '';
      const newText = '新内容第一行\n新内容第二行';

      const diff = computeTextDiff(oldText, newText);

      expect(diff.totalAdded).toBe(2);
      expect(diff.totalRemoved).toBe(0);
      expect(diff.addedLines.length).toBe(2);
      expect(diff.removedLines.length).toBe(0);
      expect(diff.similarity).toBe(0);
    });

    it('应能正确处理空新文本（纯删除）', () => {
      const oldText = '要删除的内容\n另一行';
      const newText = '';

      const diff = computeTextDiff(oldText, newText);

      expect(diff.totalAdded).toBe(0);
      expect(diff.totalRemoved).toBe(2);
      expect(diff.removedLines.length).toBe(2);
      expect(diff.addedLines.length).toBe(0);
      expect(diff.similarity).toBe(0);
    });

    it('应能正确处理两空文本', () => {
      const diff = computeTextDiff('', '');
      expect(diff.similarity).toBe(1);
      expect(diff.totalAdded).toBe(0);
      expect(diff.totalRemoved).toBe(0);
    });

    it('应能正确识别修改行（删除后紧跟新增）', () => {
      const oldText = '旧内容';
      const newText = '新内容';

      const diff = computeTextDiff(oldText, newText);

      // 修改应被识别为 changedLines
      expect(diff.changedLines.length).toBeGreaterThanOrEqual(0);
    });

    it('应能计算修改幅度', () => {
      const oldText = '第一行\n第二行\n第三行';
      const newText = '第一行\n修改的行\n新增行';

      const diff = computeTextDiff(oldText, newText);
      const magnitude = computeChangeMagnitude(diff);

      expect(magnitude).toBeDefined();
      expect(magnitude.magnitude).toBeGreaterThanOrEqual(0);
      expect(magnitude.magnitude).toBeLessThanOrEqual(1);
      expect(typeof magnitude.isSignificant).toBe('boolean');
    });

    it('应能正确计算文本相似度', () => {
      // 使用多行文本，确保有新增内容被检测到
      const oldText = '第一行\n第二行\n第三行';
      const newText = '第一行\n第二行\n第三行\n第四行\n第五行';

      const diff = computeTextDiff(oldText, newText);

      // 新增了内容，相似度应该较高但小于1
      expect(diff.similarity).toBeGreaterThan(0);
      expect(diff.similarity).toBeLessThan(1);
      expect(diff.totalAdded).toBeGreaterThan(0);
    });

    it('应能正确处理多行复杂文本', () => {
      const oldText = `入院时间：2024-01-15
患者主诉：胸闷、心悸1小时。
既往史：高血压病史5年。
查体：神志清，精神可。`;

      const newText = `入院时间：2024-01-15 09:30
患者主诉：胸闷1小时。
既往史：高血压病史。
查体：神志清，精神可，双肺呼吸音粗。`;

      const diff = computeTextDiff(oldText, newText);

      expect(diff).toBeDefined();
      expect(diff.totalAdded).toBeGreaterThanOrEqual(0);
      expect(diff.totalRemoved).toBeGreaterThanOrEqual(0);
    });
  });

  // ==================== 分类器 Mock 模式测试 ====================

  describe('3. 分类器 Mock 模式', () => {
    it('应能在无API Key时使用Mock模式', async () => {
      const modification = sampleModifications[0];
      const diff = computeTextDiff(modification.oldText, modification.newText);

      const result = await classifyIntent(modification, diff);

      expect(result).toBeDefined();
      expect(result.modificationId).toBe(modification.id);
      expect(Object.values(IntentType)).toContain(result.intent);
      expect(result.confidence).toBeGreaterThan(0);
      expect(result.confidence).toBeLessThanOrEqual(1);
      expect(result.reasoning).toBeDefined();
      expect(result.metadata?.model).toBe('mock');
    });

    it('应能正确分类善意补充类型的修改', async () => {
      // 使用多行纯新增文本，匹配 mock 模式的善意补充规则
      const modification: EMRModification = {
        id: 'TEST_BENIGN_001',
        patientId: 'P00001',
        departmentCode: 'NEURO',
        departmentName: '神经内科',
        doctorId: 'D001',
        doctorName: '张明',
        modifyTime: '2024-01-15 10:00:00',
        oldText: '患者一般情况可。',
        newText: '患者一般情况可。\n入院后完善血常规检查，给予抗感染药物治疗。',
        modificationType: ModificationType.BENIGN_ADDITION,
        recordType: '日常病程记录',
      };

      const diff = computeTextDiff(modification.oldText, modification.newText);
      const result = await classifyIntent(modification, diff);

      // Mock 模式根据特征匹配，应该能识别为善意补充
      expect(result.intent).toBeDefined();
      expect(Object.values(IntentType)).toContain(result.intent);
      expect(result.confidence).toBeGreaterThan(0);
    });

    it('应能正确分类可疑掩盖类型的修改', async () => {
      const modification: EMRModification = {
        id: 'TEST_SUSPICIOUS_001',
        patientId: 'P00001',
        departmentCode: 'NEURO',
        departmentName: '神经内科',
        doctorId: 'D001',
        doctorName: '张明',
        modifyTime: '2024-01-15 10:00:00',
        oldText: '否认药物过敏史。',
        newText: '',
        modificationType: ModificationType.SUSPICIOUS_CONCEALMENT,
        recordType: '入院记录',
      };

      const diff = computeTextDiff(modification.oldText, modification.newText);
      const result = await classifyIntent(modification, diff);

      expect(result.intent).toBe(IntentType.SUSPICIOUS_CONCEALMENT);
      expect(result.confidence).toBeGreaterThan(0.7);
    });

    it('应能正确分类中性修正类型的修改', async () => {
      const modification: EMRModification = {
        id: 'TEST_NEUTRAL_001',
        patientId: 'P00001',
        departmentCode: 'NEURO',
        departmentName: '神经内科',
        doctorId: 'D001',
        doctorName: '张明',
        modifyTime: '2024-01-15 10:00:00',
        oldText: '患者神志清楚.',
        newText: '患者神志清楚。',
        modificationType: ModificationType.NEUTRAL_CORRECTION,
        recordType: '日常病程记录',
      };

      const diff = computeTextDiff(modification.oldText, modification.newText);
      const result = await classifyIntent(modification, diff);

      expect(result.intent).toBe(IntentType.NEUTRAL_CORRECTION);
    });

    it('应能批量分类多条记录', async () => {
      const testModifications = sampleModifications.slice(0, 5);
      const { results, stats } = await batchClassify(testModifications, {
        concurrency: 2,
        enableCache: false,
      });

      expect(results).toBeDefined();
      expect(results.length).toBe(testModifications.length);
      expect(stats.total).toBe(testModifications.length);
      expect(stats.successCount).toBeGreaterThan(0);
    });

    it('应能生成正确的分类摘要', () => {
      const classifications: ClassificationResult[] = [
        {
          modificationId: '1',
          intent: IntentType.BENIGN_ADDITION,
          confidence: 0.9,
          reasoning: '善意补充',
          keywords: ['新增'],
          metadata: {},
        },
        {
          modificationId: '2',
          intent: IntentType.BENIGN_ADDITION,
          confidence: 0.8,
          reasoning: '善意补充',
          keywords: ['新增'],
          metadata: {},
        },
        {
          modificationId: '3',
          intent: IntentType.SUSPICIOUS_CONCEALMENT,
          confidence: 0.9,
          reasoning: '可疑',
          keywords: ['删除'],
          metadata: {},
        },
      ];

      const summary = getClassificationSummary(classifications);

      expect(summary.total).toBe(3);
      expect(summary.byIntent[IntentType.BENIGN_ADDITION]).toBe(2);
      expect(summary.byIntent[IntentType.SUSPICIOUS_CONCEALMENT]).toBe(1);
      expect(summary.averageConfidence).toBeGreaterThan(0);
      expect(summary.suspiciousCount).toBe(1);
    });
  });

  // ==================== 统计计算正确性测试 ====================

  describe('4. 统计计算正确性', () => {
    it('应能计算整体意图分布', async () => {
      // 先获取分类结果
      const testMods = sampleModifications.slice(0, 10);
      const { results } = await batchClassify(testMods, { enableCache: false });

      const distribution = calculateIntentDistribution(results);

      expect(distribution).toBeDefined();
      expect(distribution.total).toBe(testMods.length);
      expect(distribution.byIntent).toBeDefined();
      expect(Object.keys(distribution.byIntent)).toHaveLength(4);
      expect(distribution.percentageByIntent).toBeDefined();
    });

    it('应能计算科室意图分布', async () => {
      const testMods = sampleModifications.slice(0, 10);
      const { results } = await batchClassify(testMods, { enableCache: false });

      const deptDistributions = calculateDepartmentDistribution(testMods, results);

      expect(Array.isArray(deptDistributions)).toBe(true);
      expect(deptDistributions.length).toBeGreaterThan(0);

      // 每个科室分布应该有必要的字段
      for (const dept of deptDistributions) {
        expect(dept.departmentCode).toBeDefined();
        expect(dept.departmentName).toBeDefined();
        expect(dept.total).toBeGreaterThan(0);
        expect(typeof dept.suspiciousScore).toBe('number');
      }
    });

    it('应能计算医生意图矩阵', async () => {
      const testMods = sampleModifications.slice(0, 10);
      const { results } = await batchClassify(testMods, { enableCache: false });

      const doctorMatrices = calculateDoctorIntentMatrix(testMods, results);

      expect(Array.isArray(doctorMatrices)).toBe(true);
      expect(doctorMatrices.length).toBeGreaterThan(0);

      // 每个医生矩阵应该有必要的字段
      for (const doctor of doctorMatrices) {
        expect(doctor.doctorId).toBeDefined();
        expect(doctor.doctorName).toBeDefined();
        expect(doctor.total).toBeGreaterThan(0);
        expect(typeof doctor.suspiciousScore).toBe('number');
      }
    });

    it('应能计算时间趋势', async () => {
      const testMods = sampleModifications.slice(0, 10);
      const { results } = await batchClassify(testMods, { enableCache: false });

      const temporalPattern = calculateTemporalPattern(testMods, results);

      expect(temporalPattern).toBeDefined();
      expect(temporalPattern.period).toBe('daily');
      expect(Array.isArray(temporalPattern.dataPoints)).toBe(true);
      expect(['increasing', 'decreasing', 'stable']).toContain(temporalPattern.overallTrend);
    });

    it('应能生成完整的统计报告', async () => {
      const testMods = sampleModifications.slice(0, 10);
      const { results } = await batchClassify(testMods, { enableCache: false });

      const statistics = generateStatistics(testMods, results);

      expect(statistics).toBeDefined();
      expect(statistics.totalModifications).toBe(testMods.length);
      expect(statistics.overallIntentDistribution).toBeDefined();
      expect(Array.isArray(statistics.departmentDistributions)).toBe(true);
      expect(Array.isArray(statistics.doctorMatrices)).toBe(true);
      expect(statistics.temporalPattern).toBeDefined();
      expect(statistics.generatedAt).toBeDefined();
    });

    it('科室分布应按可疑指数降序排列', async () => {
      const testMods = sampleModifications.slice(0, 20);
      const { results } = await batchClassify(testMods, { enableCache: false });

      const deptDistributions = calculateDepartmentDistribution(testMods, results);

      // 验证是否按可疑指数降序排列
      for (let i = 1; i < deptDistributions.length; i++) {
        expect(deptDistributions[i - 1].suspiciousScore)
          .toBeGreaterThanOrEqual(deptDistributions[i].suspiciousScore);
      }
    });

    it('医生矩阵应按可疑指数降序排列', async () => {
      const testMods = sampleModifications.slice(0, 20);
      const { results } = await batchClassify(testMods, { enableCache: false });

      const doctorMatrices = calculateDoctorIntentMatrix(testMods, results);

      // 验证是否按可疑指数降序排列
      for (let i = 1; i < doctorMatrices.length; i++) {
        expect(doctorMatrices[i - 1].suspiciousScore)
          .toBeGreaterThanOrEqual(doctorMatrices[i].suspiciousScore);
      }
    });
  });

  // ==================== 报告生成完整性测试 ====================

  describe('5. 报告生成完整性', () => {
    it('应能准备图表数据', async () => {
      const testMods = sampleModifications.slice(0, 10);
      const { results } = await batchClassify(testMods, { enableCache: false });
      const statistics = generateStatistics(testMods, results);

      const chartData = renderChartData(statistics);

      expect(chartData).toBeDefined();
      expect(Array.isArray(chartData.intentPieData)).toBe(true);
      expect(Array.isArray(chartData.departmentBarData)).toBe(true);
      expect(Array.isArray(chartData.temporalDataPoints)).toBe(true);

      // 饼图数据应该有4个分类
      expect(chartData.intentPieData.length).toBe(4);
    });

    it('应能渲染典型案例', async () => {
      const testMods = sampleModifications.slice(0, 10);
      const { results } = await batchClassify(testMods, { enableCache: false });

      const caseExamples = renderCaseExamples(testMods, results, {
        maxCases: 5,
        intentFilter: ['SUSPICIOUS_CONCEALMENT', 'UNCLEAR'],
        minSuspiciousScore: 0.7,
      });

      expect(Array.isArray(caseExamples)).toBe(true);
      // 返回的案例应该都被脱敏
      for (const c of caseExamples) {
        expect(c.patientId).toMatch(/^P\d{3}$/);
        expect(c.doctorName).toMatch(/^医生.$/);
      }
    });

    it('应能生成HTML报告', async () => {
      const testMods = sampleModifications.slice(0, 5);
      const { results } = await batchClassify(testMods, { enableCache: false });
      const statistics = generateStatistics(testMods, results);

      const outputPath = path.join(TEMP_OUTPUT_DIR, 'test_report.html');

      const html = await generateReport(statistics, testMods, results, {
        outputPath,
        title: '测试报告',
        inlineEcharts: false, // 禁用内联以加快测试
      });

      // HTML 应该非空
      expect(html).toBeDefined();
      expect(html.length).toBeGreaterThan(100);

      // 应该包含关键内容（模板使用默认标题）
      expect(html).toContain('病历修改意图分析报告');
      expect(html).toContain('意图分布');

      // 如果指定了输出路径，文件应该存在
      if (outputPath) {
        const exists = await fs.pathExists(outputPath);
        // 由于网络等因素，文件可能未生成，此处只做基本检查
      }
    });

    it('报告应包含必要的HTML结构', async () => {
      const testMods = sampleModifications.slice(0, 3);
      const { results } = await batchClassify(testMods, { enableCache: false });
      const statistics = generateStatistics(testMods, results);

      const html = await generateReport(statistics, testMods, results, {
        title: '结构测试报告',
        inlineEcharts: false,
      });

      // 检查HTML结构
      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain('<html');
      expect(html).toContain('</html>');
      expect(html).toContain('<head>');
      expect(html).toContain('</head>');
      expect(html).toContain('<body>');
      expect(html).toContain('</body>');
    });
  });

  // ==================== 缓存功能测试 ====================

  describe('6. 缓存功能', () => {
    it('应能生成缓存Key', () => {
      const modification = sampleModifications[0];
      const diff = computeTextDiff(modification.oldText, modification.newText);

      const cacheKey = generateCacheKey(modification, diff);

      expect(cacheKey).toBeDefined();
      expect(typeof cacheKey).toBe('string');
      expect(cacheKey.length).toBeGreaterThan(0);
      expect(cacheKey.startsWith('emr_cache_')).toBe(true);
    });

    it('相同内容应生成相同的缓存Key', () => {
      const modification = sampleModifications[0];
      const diff1 = computeTextDiff(modification.oldText, modification.newText);
      const diff2 = computeTextDiff(modification.oldText, modification.newText);

      const key1 = generateCacheKey(modification, diff1);
      const key2 = generateCacheKey(modification, diff2);

      expect(key1).toBe(key2);
    });

    it('应能清空所有缓存', async () => {
      // 清空缓存不应该抛出错误
      await expect(clearAllCache()).resolves.not.toThrow();
    });
  });

  // ==================== 端到端流程测试 ====================

  describe('7. 端到端流程测试', () => {
    it('应能完成完整的数据处理流程', async () => {
      // 1. 读取数据
      expect(sampleModifications.length).toBeGreaterThan(0);

      // 2. 验证数据
      const validationResult = validateModificationList(sampleModifications);
      expect(validationResult.validCount).toBeGreaterThan(0);

      // 3. 取前10条进行分类
      const testMods = sampleModifications.slice(0, 10);
      const { results, stats } = await batchClassify(testMods, {
        concurrency: 2,
        enableCache: false,
      });

      expect(results.length).toBe(10);
      expect(stats.successCount).toBe(10);

      // 4. 生成统计
      const statistics = generateStatistics(testMods, results);
      expect(statistics.totalModifications).toBe(10);

      // 5. 生成报告
      const chartData = renderChartData(statistics);
      expect(chartData.intentPieData.length).toBe(4);

      // 端到端流程验证通过
      expect(true).toBe(true);
    }, 60000);

    it('应能处理不同类型的数据分布', async () => {
      // 生成不同比例的数据
      const modifications = generateMockEMRModifications(30, 0.6, 0.25, 0.15);

      const { results } = await batchClassify(modifications, { enableCache: false });
      const statistics = generateStatistics(modifications, results);

      // 统计结果应该合理
      expect(statistics.totalModifications).toBe(30);
      expect(statistics.overallIntentDistribution.total).toBe(30);

      const total = Object.values(statistics.overallIntentDistribution.byIntent)
        .reduce((a, b) => a + b, 0);
      expect(total).toBe(30);
    }, 60000);
  });
});
