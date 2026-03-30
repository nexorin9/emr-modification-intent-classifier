# 病历修改意图智能分类器

病历修改记录智能分析工具，读取EMR修改记录，提取文本差异，用LLM对每次修改做意图分类（善意补充/中性修正/可疑掩盖），生成科室/医生维度的修改意图分布报告，帮助质控科识别病历修改的可疑模式。

## 项目背景

在医院的日常质量管理中，病历修改记录是医疗质量控制的重要数据来源。传统的病历质控主要依赖人工抽查，存在覆盖范围有限、主观性强、效率低下等问题。

本工具旨在利用 AI 技术，对病历修改记录进行批量智能分析：
- 自动识别修改意图（善意补充 vs 可疑掩盖）
- 发现修改模式异常的可疑医生
- 为质控科提供量化、可视化的决策支持

**使用场景**：
- 质控科月度病历质量抽查
- 医疗纠纷的事前证据梳理
- 等级评审的病历管理自查
- 医保办对可疑修改的追踪

## 功能特性

- **文本差异提取**：使用 diff 算法精确提取修改前后的文本差异
- **LLM 意图分类**：支持配置化切换模型和 API 端点
- **多维度统计**：科室维度、医生维度、时间维度分析
- **HTML 报告**：生成可在浏览器中直接打开的独立报告
- **离线运行**：支持 Mock 模式，无需真实 API Key
- **批量处理**：支持大量记录的并发处理和进度显示
- **结果导出**：支持 CSV/JSON 格式导出分类结果
- **科室报告**：支持按科室独立生成报告
- **数据脱敏**：报告中自动脱敏处理，保护患者隐私

## 技术栈

- Node.js / TypeScript
- LLM API (支持 OpenAI 兼容接口)
- Handlebars 模板引擎
- ECharts 图表库

## 快速开始

### 安装依赖

```bash
npm install
```

### 配置环境变量

复制 `.env.example` 为 `.env`，填入必要的配置：

```bash
cp .env.example .env
```

### 编译 TypeScript

```bash
npm run build
```

### 生成模拟数据（可选）

如果还没有真实数据，可以使用模拟数据进行测试：

```bash
node dist/index.js --generate-data
```

这会在 `data/mock_emr_modifications.json` 生成 100 条模拟记录。

### 使用 Mock 模式运行（无需 API Key）

```bash
# 使用内置模拟数据
node dist/index.js --mock

# 使用模拟数据文件
node dist/index.js --mock --input data/sample_modifications.json --output dist/

# 生成所有科室的独立报告
node dist/index.js --mock --input data/sample_modifications.json --all-departments

# 导出为 CSV 格式
node dist/index.js --mock --input data/sample_modifications.json --export-csv

# 导出为 JSON 格式
node dist/index.js --mock --input data/sample_modifications.json --export-json
```

### 使用真实 API 运行

```bash
# 设置 API Key
export OPENAI_API_KEY=your_api_key_here

# 使用真实 API 分析
node dist/index.js --input data/sample_modifications.json --output dist/

# 指定模型和端点
node dist/index.js --api-key your_key --base-url https://api.openai.com/v1 --model gpt-4o-mini
```

### 查看报告

生成的报告位于 `dist/` 目录：
- HTML 报告：`dist/emr_intent_report_YYYYMMDD_HHMMSS.html`
- 科室报告：`dist/department_reports/`
- CSV 导出：`dist/emr_classifications_YYYYMMDD_HHMMSS.csv`
- JSON 导出：`dist/emr_classifications_YYYYMMDD_HHMMSS.json`

## 项目结构

```
emr-modification-intent-classifier/
├── src/                    # 源代码
│   ├── core/              # 核心模块
│   ├── utils/             # 工具函数
│   └── types/             # 类型定义
├── data/                  # 数据目录
├── templates/              # Handlebars 模板
├── dist/                  # 构建输出
└── tests/                 # 测试文件
```

## 配置说明

### 环境变量配置

复制 `.env.example` 为 `.env` 后，配置以下变量：

```bash
# LLM API 配置（必填，除非使用 --mock）
OPENAI_API_KEY=your_api_key_here
LLM_MODEL=gpt-4o-mini
LLM_BASE_URL=https://api.openai.com/v1

# 可选：其他 LLM 提供商
# ANTHROPIC_API_KEY=your_anthropic_key_here
# AZURE_OPENAI_KEY=your_azure_key_here
# AZURE_OPENAI_ENDPOINT=https://your-resource.openai.azure.com/

# 应用设置
NODE_ENV=development
LOG_LEVEL=info

# 速率限制
API_RATE_LIMIT=10
API_TIMEOUT=60000

# 缓存设置
CACHE_ENABLED=true
CACHE_TTL=86400
```

### 配置项详解

| 配置项 | 必填 | 默认值 | 说明 |
|--------|------|--------|------|
| OPENAI_API_KEY | 是* | - | LLM API 密钥，*使用 --mock 时可不填 |
| LLM_MODEL | 否 | gpt-4o-mini | 模型名称，支持 OpenAI 兼容接口 |
| LLM_BASE_URL | 否 | https://api.openai.com/v1 | API 端点地址 |
| NODE_ENV | 否 | development | 运行环境 |
| LOG_LEVEL | 否 | info | 日志级别：debug, info, warn, error |
| API_RATE_LIMIT | 否 | 10 | API 请求速率限制（每分钟） |
| API_TIMEOUT | 否 | 60000 | API 请求超时（毫秒） |
| CACHE_ENABLED | 否 | true | 是否启用缓存 |
| CACHE_TTL | 否 | 86400 | 缓存有效期（秒），默认 24 小时 |

### 命令行参数

除了环境变量，也可通过命令行参数覆盖配置：

| 参数 | 说明 |
|------|------|
| --input, -i | 输入数据文件路径 |
| --output, -o | 输出报告目录 |
| --api-key, -k | LLM API 密钥 |
| --base-url, -b | API 端点 |
| --model, -m | 模型名称 |
| --mock | 使用 mock 模式 |
| --generate-data, -g | 生成模拟数据 |
| --output-format, -f | 输出格式：html, json, csv |
| --department, -d | 按科室筛选 |
| --all-departments, -a | 生成所有科室独立报告 |
| --concurrency, -c | 并发数（默认 3） |
| --no-cache | 禁用缓存 |
| --export-csv | 导出为 CSV |
| --export-json | 导出为 JSON |

## 输出报告解读

HTML 报告包含以下部分：

### 1. 统计摘要卡片

位于报告顶部，显示关键指标的汇总数据：

| 指标 | 说明 |
|------|------|
| 总修改记录数 | 本次分析的总修改次数 |
| 善意补充占比 | 合理补充的比例，过高可能说明首次录入不够完整 |
| 中性修正占比 | 格式调整的比例 |
| 可疑掩盖占比 | 需要重点关注的比例，过高需进一步核查 |

### 2. 意图分布饼图

展示三类意图的整体占比：
- **善意补充**（绿色）：正常医疗行为的补充
- **中性修正**（蓝色）：格式和规范性的调整
- **可疑掩盖**（红色）：需要质控科关注的修改

### 3. 科室对比柱状图

各科室的可疑修改比例对比，用于发现异常科室。可疑比例 = 可疑掩盖数 / 总修改数。

**如何解读**：
- 柱状图越高，可疑比例越大
- 显著高于平均水平的科室建议重点抽查

### 4. 可疑医生排名表

列出可疑指数最高的医生：

| 字段 | 说明 |
|------|------|
| 排名 | 按可疑指数排序 |
| 医生代号 | 已脱敏处理 |
| 科室 | 所属科室 |
| 可疑指数 | 综合计算的量化指标（0-100） |
| 修改次数 | 该医生的总修改次数 |
| 典型案例 | 简要描述最可疑的修改内容 |

**可疑指数计算说明**：
- 可疑修改 × 3 分
- 中性修改 × 1 分
- 善意补充 × 0 分
- 归一化到 0-100 分

### 5. 时间趋势图

展示每日修改次数和可疑比例趋势，用于发现时间异常点。

### 6. 典型案例展示

点击医生行可展开查看其典型可疑案例，已进行脱敏处理：
- 患者 ID 脱敏为：P001, P002...
- 医生姓名脱敏为：医生A, 医生B...

### 7. 数据导出

报告页面底部提供 CSV/JSON 导出功能，可将分类结果导出进行二次分析。

## 常见问题

### Q1: 如何获取 API Key？

本工具支持 OpenAI 兼容接口的 API Key。您可以：
1. 申请 OpenAI API Key：https://platform.openai.com/api-keys
2. 使用支持 OpenAI 兼容接口的其他 LLM 服务（如硅基流动、阿里云等）
3. 使用 Azure OpenAI Service

### Q2: Mock 模式的结果准确吗？

Mock 模式使用预设规则进行分类，用于测试和演示。真实场景下：
- Mock 模式结果仅供参考，不能用于正式质控
- 建议使用真实 API Key 进行实际分析

### Q3: 如何处理数据格式？

输入数据应为 JSON 格式，包含以下字段：

```json
{
  "id": "记录唯一标识",
  "patientId": "患者ID",
  "departmentCode": "科室编码",
  "departmentName": "科室名称",
  "doctorId": "医生工号",
  "doctorName": "医生姓名",
  "modifyTime": "修改时间",
  "oldText": "修改前文本",
  "newText": "修改后文本",
  "modificationType": "修改类型（用于验证，非必需）",
  "recordType": "病程记录类型"
}
```

也可以使用 `data/sample_modifications.json` 作为参考格式。

### Q4: 分类结果如何用于实际质控？

1. 生成报告后，重点关注「可疑医生排名」
2. 可疑指数 > 60 的医生建议人工抽查
3. 点击医生行查看典型案例详情
4. 结合报告中的科室对比和时间趋势进行综合判断

### Q5: 如何提高分类准确性？

1. 使用更强大的模型（如 gpt-4o）
2. 确保输入的 oldText 和 newText 内容完整
3. 对于边界情况，可在 prompt 中添加更多示例
4. 定期用已知结果的数据验证模型表现

### Q6: 报告可以打印吗？

是的，HTML 报告已内置打印友好样式。使用浏览器打印功能（Ctrl+P / Cmd+P）即可导出为 PDF。

### Q7: 如何批量分析多个月的数据？

可以多次运行分析，每次使用不同的输入文件，报告会自动按时间戳区分。也可以将多个月份的数据合并为一个 JSON 文件后一次性分析。

## License

MIT

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
