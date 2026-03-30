# EMR Modification Intent Classifier

An intelligent EMR modification record analysis tool that reads EMR modification records, extracts text differences, uses LLM to classify each modification intent (benign supplement / neutral correction / suspicious cover-up), and generates modification intent distribution reports by department/doctor, helping the quality control department identify suspicious patterns in medical record modifications.

## Project Background

In daily hospital quality management, EMR modification records are an important data source for medical quality control. Traditional medical record quality control mainly relies on manual spot checks, which have problems such as limited coverage, strong subjectivity, and low efficiency.

This tool aims to use AI technology for batch intelligent analysis of EMR modification records:
- Automatically identify modification intent (benign supplement vs. suspicious cover-up)
- Discover suspicious doctors with abnormal modification patterns
- Provide quantitative, visualized decision support for quality control departments

**Use Cases**:
- Quality control department monthly medical record quality spot checks
- Pre-litigation evidence sorting for medical disputes
- Medical record management self-inspection for grade evaluation
- Tracking of suspicious modifications by medical insurance office

## Features

- **Text Difference Extraction**: Precise extraction of text differences before and after modification using diff algorithm
- **LLM Intent Classification**: Configurable model and API endpoint switching
- **Multi-dimensional Statistics**: Department, doctor, and time dimension analysis
- **HTML Reports**: Independent reports that can be opened directly in a browser
- **Offline Operation**: Mock mode supported, no real API Key required
- **Batch Processing**: Concurrent processing and progress display for large volumes of records
- **Result Export**: CSV/JSON format export of classification results
- **Department Reports**: Independent report generation by department
- **Data Anonymization**: Automatic anonymization in reports to protect patient privacy

## Tech Stack

- Node.js / TypeScript
- LLM API (OpenAI compatible interface)
- Handlebars templating engine
- ECharts charting library

## Quick Start

### Install Dependencies

```bash
npm install
```

### Configure Environment Variables

Copy `.env.example` to `.env` and fill in the necessary configuration:

```bash
cp .env.example .env
```

### Compile TypeScript

```bash
npm run build
```

### Generate Mock Data (Optional)

If you don't have real data yet, you can use mock data for testing:

```bash
node dist/index.js --generate-data
```

This will generate 100 mock records in `data/mock_emr_modifications.json`.

### Run in Mock Mode (No API Key Required)

```bash
# Use built-in mock data
node dist/index.js --mock

# Use mock data file
node dist/index.js --mock --input data/sample_modifications.json --output dist/

# Generate independent reports for all departments
node dist/index.js --mock --input data/sample_modifications.json --all-departments

# Export as CSV format
node dist/index.js --mock --input data/sample_modifications.json --export-csv

# Export as JSON format
node dist/index.js --mock --input data/sample_modifications.json --export-json
```

### Run with Real API

```bash
# Set API Key
export OPENAI_API_KEY=your_api_key_here

# Use real API for analysis
node dist/index.js --input data/sample_modifications.json --output dist/

# Specify model and endpoint
node dist/index.js --api-key your_key --base-url https://api.openai.com/v1 --model gpt-4o-mini
```

### View Reports

Generated reports are located in the `dist/` directory:
- HTML Report: `dist/emr_intent_report_YYYYMMDD_HHMMSS.html`
- Department Reports: `dist/department_reports/`
- CSV Export: `dist/emr_classifications_YYYYMMDD_HHMMSS.csv`
- JSON Export: `dist/emr_classifications_YYYYMMDD_HHMMSS.json`

## Project Structure

```
emr-modification-intent-classifier/
├── src/                    # Source code
│   ├── core/              # Core modules
│   ├── utils/             # Utility functions
│   └── types/             # Type definitions
├── data/                  # Data directory
├── templates/              # Handlebars templates
├── dist/                  # Build output
└── tests/                 # Test files
```

## Configuration

### Environment Variables

After copying `.env.example` to `.env`, configure the following variables:

```bash
# LLM API Configuration (Required unless using --mock)
OPENAI_API_KEY=your_api_key_here
LLM_MODEL=gpt-4o-mini
LLM_BASE_URL=https://api.openai.com/v1

# Optional: Other LLM providers
# ANTHROPIC_API_KEY=your_anthropic_key_here
# AZURE_OPENAI_KEY=your_azure_key_here
# AZURE_OPENAI_ENDPOINT=https://your-resource.openai.azure.com/

# Application Settings
NODE_ENV=development
LOG_LEVEL=info

# Rate Limiting
API_RATE_LIMIT=10
API_TIMEOUT=60000

# Cache Settings
CACHE_ENABLED=true
CACHE_TTL=86400
```

### Configuration Options

| Config | Required | Default | Description |
|--------|----------|---------|-------------|
| OPENAI_API_KEY | Yes* | - | LLM API key, *not required when using --mock |
| LLM_MODEL | No | gpt-4o-mini | Model name, supports OpenAI compatible interface |
| LLM_BASE_URL | No | https://api.openai.com/v1 | API endpoint |
| NODE_ENV | No | development | Runtime environment |
| LOG_LEVEL | No | info | Log level: debug, info, warn, error |
| API_RATE_LIMIT | No | 10 | API request rate limit (per minute) |
| API_TIMEOUT | No | 60000 | API request timeout (milliseconds) |
| CACHE_ENABLED | No | true | Enable caching |
| CACHE_TTL | No | 86400 | Cache TTL (seconds), default 24 hours |

### Command Line Arguments

You can also override configuration via command line arguments:

| Argument | Description |
|----------|-------------|
| --input, -i | Input data file path |
| --output, -o | Output report directory |
| --api-key, -k | LLM API key |
| --base-url, -b | API endpoint |
| --model, -m | Model name |
| --mock | Use mock mode |
| --generate-data, -g | Generate mock data |
| --output-format, -f | Output format: html, json, csv |
| --department, -d | Filter by department |
| --all-departments, -a | Generate independent reports for all departments |
| --concurrency, -c | Concurrency number (default 3) |
| --no-cache | Disable cache |
| --export-csv | Export as CSV |
| --export-json | Export as JSON |

## Report Interpretation

The HTML report contains the following sections:

### 1. Statistics Summary Cards

Located at the top of the report, displaying summary data for key metrics:

| Metric | Description |
|--------|-------------|
| Total Modification Records | Total number of modifications in this analysis |
| Benign Supplement Ratio | Proportion of reasonable supplements, too high may indicate incomplete initial entry |
| Neutral Correction Ratio | Proportion of format adjustments |
| Suspicious Cover-up Ratio | Proportion requiring quality control attention, too high requires further investigation |

### 2. Intent Distribution Pie Chart

Shows the overall proportion of three intent types:
- **Benign Supplement** (Green): Supplements for normal medical behavior
- **Neutral Correction** (Blue): Format and standardization adjustments
- **Suspicious Cover-up** (Red): Modifications requiring quality control attention

### 3. Department Comparison Bar Chart

Comparison of suspicious modification ratios across departments to identify abnormal departments. Suspicious ratio = suspicious cover-up count / total modifications.

**How to Interpret**:
- Higher bars indicate larger suspicious ratios
- Departments significantly above average are recommended for key spot checks

### 4. Suspicious Doctor Ranking Table

Lists doctors with the highest suspicious indices:

| Field | Description |
|-------|-------------|
| Rank | Sorted by suspicious index |
| Doctor Code | Anonymized |
| Department | Affiliated department |
| Suspicious Index | Comprehensively calculated quantitative indicator (0-100) |
| Modification Count | Total modifications for this doctor |
| Typical Case | Brief description of the most suspicious modification |

**Suspicious Index Calculation**:
- Suspicious modification × 3 points
- Neutral modification × 1 point
- Benign supplement × 0 points
- Normalized to 0-100 points

### 5. Time Trend Chart

Shows daily modification counts and suspicious ratio trends to identify time anomalies.

### 6. Typical Case Display

Click on a doctor row to expand and view their typical suspicious cases (anonymized):
- Patient ID anonymized to: P001, P002...
- Doctor name anonymized to: Doctor A, Doctor B...

### 7. Data Export

CSV/JSON export functionality at the bottom of the report page for secondary analysis of classification results.

## FAQ

### Q1: How to get an API Key?

This tool supports API keys from OpenAI compatible interfaces. You can:
1. Apply for OpenAI API Key: https://platform.openai.com/api-keys
2. Use other LLM services with OpenAI compatible interfaces (such as SiliconFlow, Alibaba Cloud, etc.)
3. Use Azure OpenAI Service

### Q2: Are Mock mode results accurate?

Mock mode uses preset rules for classification, for testing and demonstration. In real scenarios:
- Mock mode results are for reference only and cannot be used for formal quality control
- It is recommended to use a real API Key for actual analysis

### Q3: How to handle data format?

Input data should be in JSON format with the following fields:

```json
{
  "id": "Record unique identifier",
  "patientId": "Patient ID",
  "departmentCode": "Department code",
  "departmentName": "Department name",
  "doctorId": "Doctor ID",
  "doctorName": "Doctor name",
  "modifyTime": "Modification time",
  "oldText": "Text before modification",
  "newText": "Text after modification",
  "modificationType": "Modification type (for verification, not required)",
  "recordType": "Medical record type"
}
```

You can also use `data/sample_modifications.json` as a reference format.

### Q4: How to use classification results for actual quality control?

1. After generating the report, focus on "Suspicious Doctor Ranking"
2. Doctors with suspicious index > 60 are recommended for manual spot check
3. Click on doctor rows to view typical case details
4. Make comprehensive judgments combining department comparison and time trends in the report

### Q5: How to improve classification accuracy?

1. Use more powerful models (e.g., gpt-4o)
2. Ensure oldText and newText content is complete
3. For edge cases, add more examples in the prompt
4. Regularly validate model performance with known result data

### Q6: Can the report be printed?

Yes, the HTML report has built-in print-friendly styles. Use the browser print function (Ctrl+P / Cmd+P) to export as PDF.

### Q7: How to batch analyze multiple months of data?

You can run analysis multiple times, each time using different input files. Reports are automatically timestamped. You can also merge data from multiple months into a single JSON file for one-time analysis.

## License

MIT

---

## Support the Author

If you find this project helpful, feel free to buy me a coffee! ☕

![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| Chain | Address |
|-------|---------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
