/**
 * CLI 主程序 - 病历修改意图智能分类器
 * 支持命令行参数解析、数据输入、分类执行、报告输出
 */

import * as fs from 'fs-extra';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { EMRModification, generateMockEMRModifications } from './utils/mockDataGenerator';
import { computeTextDiff, TextDiff } from './core/diffEngine';
import { classifyIntent, batchClassify, ClassificationResult, IntentType } from './core/intentClassifier';
import { generateStatistics, StatisticsResult } from './core/statistics';
import { generateReport, generateDepartmentReports } from './core/reportGenerator';
import { exportToJSON, exportToCSV, generateExportFilename } from './core/dataExporter';

// CLI 参数接口
interface CLIArgs {
  input?: string;           // 输入数据文件路径
  output?: string;          // 输出报告目录
  apiKey?: string;          // LLM API Key
  baseUrl?: string;         // LLM API Base URL
  model?: string;          // LLM 模型
  mock: boolean;           // 是否使用 mock 模式
  help: boolean;           // 显示帮助
  version: boolean;        // 显示版本
  generateData: boolean;   // 生成模拟数据
  outputFormat?: string;   // 输出格式 (html, json, csv)
  department?: string;     // 按科室筛选（单个科室）
  allDepartments: boolean;  // 生成所有科室独立报告
  concurrency?: number;    // 并发数
  enableCache: boolean;    // 是否启用缓存
  exportCsv?: boolean;    // 导出为 CSV
  exportJson?: boolean;    // 导出为 JSON
}

// 解析命令行参数
function parseArgs(argv: string[]): CLIArgs {
  const args: CLIArgs = {
    mock: false,
    help: false,
    version: false,
    generateData: false,
    enableCache: true,
    exportCsv: false,
    exportJson: false,
    allDepartments: false,
  };

  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];

    switch (arg) {
      case '--input':
      case '-i':
        args.input = argv[++i];
        break;
      case '--output':
      case '-o':
        args.output = argv[++i];
        break;
      case '--api-key':
      case '-k':
        args.apiKey = argv[++i];
        break;
      case '--base-url':
      case '-b':
        args.baseUrl = argv[++i];
        break;
      case '--model':
      case '-m':
        args.model = argv[++i];
        break;
      case '--mock':
      case '--mock-mode':
        args.mock = true;
        break;
      case '--generate-data':
      case '-g':
        args.generateData = true;
        break;
      case '--output-format':
      case '-f':
        args.outputFormat = argv[++i];
        break;
      case '--department':
      case '-d':
        args.department = argv[++i];
        break;
      case '--all-departments':
      case '-a':
        args.allDepartments = true;
        break;
      case '--concurrency':
      case '-c':
        args.concurrency = parseInt(argv[++i]) || 3;
        break;
      case '--no-cache':
        args.enableCache = false;
        break;
      case '--export-csv':
        args.exportCsv = true;
        break;
      case '--export-json':
        args.exportJson = true;
        break;
      case '--help':
      case '-h':
        args.help = true;
        break;
      case '--version':
      case '-v':
        args.version = true;
        break;
      default:
        if (arg.startsWith('--')) {
          console.warn(`未知参数: ${arg}`);
        }
    }
  }

  return args;
}

// 打印帮助信息
function printHelp(): void {
  console.log(`
病历修改意图智能分类器 v1.0.0
================================

用法: node dist/index.js [选项]

选项:
  --input, -i <path>          输入数据文件路径 (JSON格式)
  --output, -o <path>         输出报告目录 (默认: dist/)
  --api-key, -k <key>         LLM API 密钥
  --base-url, -b <url>        LLM API 基础URL
  --model, -m <model>         LLM 模型名称 (默认: gpt-4o-mini)
  --mock                       使用 mock 模式 (无需 API Key)
  --generate-data, -g          生成模拟数据
  --output-format, -f <fmt>   输出格式: html, json, csv (默认: html)
  --department, -d <code>      按科室筛选（单个科室）
  --all-departments, -a        生成所有科室的独立报告
  --concurrency, -c <n>        并发数 (默认: 3)
  --no-cache                   禁用缓存
  --export-csv                  导出结果为 CSV 格式
  --export-json                 导出结果为 JSON 格式
  --help, -h                   显示帮助信息
  --version, -v                显示版本信息

示例:
  # 使用 mock 模式运行
  node dist/index.js --mock --input data/mock_emr_modifications.json

  # 使用真实 API
  node dist/index.js --api-key your_key --input data/sample.json

  # 生成模拟数据并运行
  node dist/index.js --generate-data --mock

  # 禁用缓存运行
  node dist/index.js --mock --no-cache --input data/sample.json

  # 导出 CSV 格式
  node dist/index.js --mock --input data/sample.json --export-csv

  # 导出 JSON 格式
  node dist/index.js --mock --input data/sample.json --export-json

  # 生成所有科室独立报告
  node dist/index.js --mock --input data/sample.json --all-departments

  # 生成指定科室报告
  node dist/index.js --mock --input data/sample.json --department NEURO
  `);
}

// 打印版本信息
function printVersion(): void {
  console.log('病历修改意图智能分类器 v1.0.0');
}

// 进度显示
class ProgressDisplay {
  private total: number = 0;
  private current: number = 0;
  private startTime: number = 0;
  private description: string = '';
  private initialized: boolean = false;

  start(total: number, description: string = ''): void {
    this.total = total;
    this.current = 0;
    this.startTime = Date.now();
    this.description = description;
    this.initialized = true;
    this.print();
  }

  update(current: number): void {
    if (!this.initialized) {
      // 未初始化，忽略
      return;
    }
    this.current = Math.min(current, this.total);
    this.print();
  }

  private print(): void {
    if (!this.initialized || this.total <= 0) {
      return;
    }
    const percent = ((this.current / this.total) * 100).toFixed(1);
    const elapsed = ((Date.now() - this.startTime) / 1000).toFixed(1);
    const barLen = 30;
    const filledLen = Math.min(barLen, Math.round(barLen * this.current / this.total));
    const bar = '█'.repeat(Math.max(0, filledLen)) + '░'.repeat(Math.max(0, barLen - filledLen));
    process.stdout.write(`\r[${bar}] ${percent}% (${this.current}/${this.total}) ${this.description} - ${elapsed}s`);
    if (this.current >= this.total) {
      console.log('');
    }
  }
}

// 加载数据
async function loadData(inputPath?: string): Promise<EMRModification[]> {
  if (!inputPath) {
    console.log('未指定输入文件，使用模拟数据...');
    return generateMockEMRModifications();
  }

  console.log(`正在加载数据: ${inputPath}`);
  const content = await fs.readFile(inputPath, 'utf-8');
  const data = JSON.parse(content);

  if (Array.isArray(data)) {
    return data as EMRModification[];
  } else if (data.modifications && Array.isArray(data.modifications)) {
    return data.modifications as EMRModification[];
  } else {
    throw new Error('数据格式错误：期望 JSON 数组或包含 modifications 字段的对象');
  }
}

// 筛选科室
function filterByDepartment(
  modifications: EMRModification[],
  departmentCode?: string
): EMRModification[] {
  if (!departmentCode) return modifications;
  return modifications.filter(m => m.departmentCode === departmentCode);
}

// 主流程
async function main(argv: string[]): Promise<void> {
  // 解析参数
  const args = parseArgs(argv);

  // 加载 .env 文件
  dotenv.config();

  // 处理 --env 配置
  if (args.apiKey) {
    process.env.OPENAI_API_KEY = args.apiKey;
  }
  if (args.baseUrl) {
    process.env.LLM_BASE_URL = args.baseUrl;
  }
  if (args.model) {
    process.env.LLM_MODEL = args.model;
  }

  // 处理 --help
  if (args.help) {
    printHelp();
    return;
  }

  // 处理 --version
  if (args.version) {
    printVersion();
    return;
  }

  // 生成模拟数据
  if (args.generateData) {
    console.log('正在生成模拟数据...');
    const data = await generateMockEMRModifications();
    const outputPath = path.join(process.cwd(), 'data', 'mock_emr_modifications.json');
    await fs.ensureDir(path.dirname(outputPath));
    await fs.writeFile(outputPath, JSON.stringify(data, null, 2), 'utf-8');
    console.log(`模拟数据已生成: ${outputPath}`);
    console.log(`共 ${data.length} 条记录`);
  }

  // 生成模拟数据后退出（如果只有 --generate-data）
  if (args.generateData && !args.input && !args.mock) {
    return;
  }

  try {
    // Step 1: 加载数据
    console.log('\n========== 病历修改意图分类 ==========\n');
    const modifications = await loadData(args.input);

    // 筛选科室
    const filteredMods = filterByDepartment(modifications, args.department);
    console.log(`共加载 ${filteredMods.length} 条修改记录`);

    if (args.department) {
      console.log(`已筛选科室: ${args.department}`);
    }

    // Step 2: 批量分类
    console.log('\n正在进行意图分类...\n');
    const progress = new ProgressDisplay();
    const concurrency = args.concurrency || 3;

    const { results, stats } = await batchClassify(
      filteredMods,
      {
        concurrency,
        enableCache: args.enableCache,
        onProgress: (current, total, id) => {
          if (current === 0) {
            progress.start(total, `处理 ${id}`);
          } else {
            progress.update(current);
          }
        },
      }
    );

    // Step 3: 统计分析
    console.log('\n正在进行统计分析...');
    const statistics = generateStatistics(filteredMods, results);

    console.log('\n========== 统计结果 ==========');
    console.log(`总修改记录: ${statistics.totalModifications}`);
    console.log(`善意补充: ${statistics.overallIntentDistribution.byIntent[IntentType.BENIGN_ADDITION]} (${statistics.overallIntentDistribution.percentageByIntent[IntentType.BENIGN_ADDITION].toFixed(1)}%)`);
    console.log(`中性修正: ${statistics.overallIntentDistribution.byIntent[IntentType.NEUTRAL_CORRECTION]} (${statistics.overallIntentDistribution.percentageByIntent[IntentType.NEUTRAL_CORRECTION].toFixed(1)}%)`);
    console.log(`可疑掩盖: ${statistics.overallIntentDistribution.byIntent[IntentType.SUSPICIOUS_CONCEALMENT]} (${statistics.overallIntentDistribution.percentageByIntent[IntentType.SUSPICIOUS_CONCEALMENT].toFixed(1)}%)`);
    console.log(`不明确: ${statistics.overallIntentDistribution.byIntent[IntentType.UNCLEAR]} (${statistics.overallIntentDistribution.percentageByIntent[IntentType.UNCLEAR].toFixed(1)}%)`);

    // Step 4: 生成报告
    const outputDir = args.output || path.join(process.cwd(), 'dist');

    await fs.ensureDir(outputDir);

    // 确定输出格式：--export-csv 和 --export-json 优先
    const useCsv = args.exportCsv;
    const useJson = args.exportJson;
    const outputFormat = args.outputFormat || 'html';

    if (useCsv) {
      console.log('\n正在导出 CSV...');
      const csvPath = path.join(outputDir, generateExportFilename('csv'));
      await exportToCSV(results, filteredMods, csvPath);
      console.log(`\nCSV 结果已导出: ${csvPath}`);
    } else if (useJson) {
      console.log('\n正在导出 JSON...');
      const jsonPath = path.join(outputDir, generateExportFilename('json'));
      await exportToJSON(results, statistics, jsonPath);
      console.log(`\nJSON 结果已导出: ${jsonPath}`);
    } else if (outputFormat === 'html') {
      console.log('\n正在生成 HTML 报告...');
      if (args.allDepartments) {
        // 生成所有科室独立报告
        const deptOutputDir = path.join(outputDir, 'department_reports');
        await fs.ensureDir(deptOutputDir);
        const reportPaths = await generateDepartmentReports(filteredMods, results, deptOutputDir);
        console.log(`\n科室报告已生成到: ${deptOutputDir}`);
        console.log('生成的报告文件:');
        reportPaths.forEach((reportPath, deptCode) => {
          console.log(`  - ${deptCode}: ${path.basename(reportPath)}`);
        });
      } else {
        const filename = `emr_intent_report_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.html`;
        const reportPath = path.join(outputDir, filename);
        await generateReport(statistics, filteredMods, results, {
          outputPath: reportPath,
          title: '病历修改意图分析报告',
        });
        console.log(`\n报告已生成: ${reportPath}`);
      }
    } else if (outputFormat === 'json') {
      const jsonPath = path.join(outputDir, generateExportFilename('json'));
      await exportToJSON(results, statistics, jsonPath);
      console.log(`\nJSON 结果已导出: ${jsonPath}`);
    } else if (outputFormat === 'csv') {
      const csvPath = path.join(outputDir, generateExportFilename('csv'));
      await exportToCSV(results, filteredMods, csvPath);
      console.log(`\nCSV 结果已导出: ${csvPath}`);
    }

    // 显示可疑医生
    if (statistics.doctorMatrices.length > 0) {
      console.log('\n========== 可疑指数最高的医生 ==========');
      const top5 = statistics.doctorMatrices.slice(0, 5);
      top5.forEach((doc, idx) => {
        console.log(`${idx + 1}. ${doc.doctorName} (${doc.departmentName}): ${doc.suspiciousScore.toFixed(2)}`);
      });
    }

    console.log('\n========== 完成 ==========\n');
  } catch (error) {
    console.error('\n执行出错:', error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

// 执行主程序
main(process.argv).catch(error => {
  console.error('未捕获的错误:', error);
  process.exit(1);
});

export { main, parseArgs, CLIArgs };
