import * as path from 'path';
import * as fs from 'fs-extra';
import * as dotenv from 'dotenv';

// Config interfaces
export interface LLMApiConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
  timeout: number;
  rateLimit: number;
}

export interface AnalysisConfig {
  mockMode: boolean;
  concurrency: number;
  cacheEnabled: boolean;
  cacheTTL: number;
}

export interface PathConfig {
  dataDir: string;
  templateDir: string;
  outputDir: string;
  cacheDir: string;
  logDir: string;
}

export interface Config {
  nodeEnv: string;
  logLevel: string;
  llm: LLMApiConfig;
  analysis: AnalysisConfig;
  paths: PathConfig;
}

// Singleton instance
let configInstance: Config | null = null;

/**
 * Load configuration from .env file
 */
export function loadConfig(): Config {
  if (configInstance) {
    return configInstance;
  }

  // Determine environment file path
  const envPath = path.resolve(process.cwd(), '.env');
  const envLocalPath = path.resolve(process.cwd(), '.env.local');

  // Try to load .env file if it exists
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }

  // Load .env.local if it exists (overrides .env)
  if (fs.existsSync(envLocalPath)) {
    dotenv.config({ path: envLocalPath });
  }

  // Build config from environment variables
  configInstance = {
    nodeEnv: process.env.NODE_ENV || 'development',
    logLevel: process.env.LOG_LEVEL || 'info',
    llm: {
      apiKey: process.env.OPENAI_API_KEY || '',
      model: process.env.LLM_MODEL || 'gpt-4o-mini',
      baseUrl: process.env.LLM_BASE_URL || 'https://api.openai.com/v1',
      timeout: parseInt(process.env.API_TIMEOUT || '60000', 10),
      rateLimit: parseInt(process.env.API_RATE_LIMIT || '10', 10),
    },
    analysis: {
      mockMode: !process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY === 'your_api_key_here',
      concurrency: parseInt(process.env.CONCURRENCY || '3', 10),
      cacheEnabled: process.env.CACHE_ENABLED !== 'false',
      cacheTTL: parseInt(process.env.CACHE_TTL || '86400', 10),
    },
    paths: {
      dataDir: path.resolve(process.cwd(), 'data'),
      templateDir: path.resolve(process.cwd(), 'templates'),
      outputDir: path.resolve(process.cwd(), 'dist'),
      cacheDir: path.resolve(process.cwd(), 'data', 'cache'),
      logDir: path.resolve(process.cwd(), 'logs'),
    },
  };

  return configInstance;
}

/**
 * Get configuration singleton
 */
export function getConfig(): Config {
  if (!configInstance) {
    return loadConfig();
  }
  return configInstance;
}

/**
 * Reset configuration (useful for testing)
 */
export function resetConfig(): void {
  configInstance = null;
}

/**
 * Validate configuration
 */
export function validateConfig(config: Config): string[] {
  const errors: string[] = [];

  if (!config.llm.model) {
    errors.push('LLM_MODEL is required');
  }

  if (!config.llm.baseUrl) {
    errors.push('LLM_BASE_URL is required');
  }

  if (config.analysis.concurrency < 1) {
    errors.push('CONCURRENCY must be at least 1');
  }

  if (config.analysis.cacheTTL < 0) {
    errors.push('CACHE_TTL must be non-negative');
  }

  return errors;
}

/**
 * Get API configuration for LLM calls
 */
export function getApiConfig(): LLMApiConfig {
  const config = getConfig();
  return config.llm;
}

/**
 * Check if mock mode is enabled
 */
export function isMockMode(): boolean {
  const config = getConfig();
  return config.analysis.mockMode;
}

/**
 * Get paths configuration
 */
export function getPathConfig(): PathConfig {
  const config = getConfig();
  return config.paths;
}
