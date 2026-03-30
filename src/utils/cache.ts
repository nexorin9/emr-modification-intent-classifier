/**
 * Classification result cache module
 * File-based cache with TTL expiration mechanism
 */

import * as fs from 'fs-extra';
import * as path from 'path';
import * as crypto from 'crypto';
import { EMRModification } from './mockDataGenerator';
import { TextDiff } from '../core/diffEngine';
import { ClassificationResult } from '../core/intentClassifier';

// Cache entry interface
export interface CacheEntry {
  key: string;
  value: ClassificationResult;
  timestamp: number;
  ttl: number;  // Expiration time in milliseconds
}

// Cache configuration
export interface CacheConfig {
  cacheDir: string;
  defaultTtl: number;  // Default TTL in milliseconds, 24 hours
  enableCache: boolean;
}

// Cache statistics
export interface CacheStats {
  hits: number;
  misses: number;
  sets: number;
  invalidations: number;
}

// Global cache statistics
const cacheStats: CacheStats = {
  hits: 0,
  misses: 0,
  sets: 0,
  invalidations: 0,
};

/**
 * Get cache configuration
 */
export function getCacheConfig(): CacheConfig {
  return {
    cacheDir: path.join(process.cwd(), 'data', 'cache'),
    defaultTtl: 24 * 60 * 60 * 1000, // 24 hours
    enableCache: process.env.ENABLE_CACHE !== 'false',
  };
}

/**
 * Generate cache key
 * Based on hash of modification content to ensure same content gets same classification result
 */
export function generateCacheKey(
  modification: EMRModification,
  diff: TextDiff
): string {
  // Build cache key components
  const keyParts = [
    modification.id,
    modification.oldText || '',
    modification.newText || '',
    modification.recordType || '',
    String(diff.similarity),
    String(diff.totalAdded),
    String(diff.totalRemoved),
    String(diff.totalChanged),
  ];

  // Add hash of modification lines for uniqueness
  const addedContent = diff.addedLines.map(l => l.content).join('|');
  const removedContent = diff.removedLines.map(l => l.content).join('|');
  const changedContent = diff.changedLines.map(c => c.oldContent + '->' + c.newContent).join('|');

  keyParts.push(addedContent, removedContent, changedContent);

  // Generate SHA256 hash
  const hash = crypto
    .createHash('sha256')
    .update(keyParts.join('|||'))
    .digest('hex')
    .substring(0, 32);

  return 'emr_cache_' + hash;
}

/**
 * Get cache file path
 */
function getCacheFilePath(cacheKey: string): string {
  const config = getCacheConfig();
  return path.join(config.cacheDir, cacheKey + '.json');
}

/**
 * Check if cache is expired
 */
function isCacheExpired(entry: CacheEntry): boolean {
  if (entry.ttl <= 0) return false; // TTL <= 0 means never expires
  return Date.now() - entry.timestamp > entry.ttl;
}

/**
 * Read from cache
 */
export async function getFromCache(
  cacheKey: string,
  options: { ttl?: number } = {}
): Promise<ClassificationResult | null> {
  const config = getCacheConfig();

  // If cache is disabled, return null
  if (!config.enableCache) {
    return null;
  }

  const filePath = getCacheFilePath(cacheKey);

  try {
    if (!(await fs.pathExists(filePath))) {
      cacheStats.misses++;
      return null;
    }

    const content = await fs.readFile(filePath, 'utf-8');
    const entry: CacheEntry = JSON.parse(content);

    // Check if expired
    if (isCacheExpired(entry)) {
      // Delete expired cache
      await fs.remove(filePath);
      cacheStats.misses++;
      return null;
    }

    cacheStats.hits++;
    return entry.value;
  } catch (error) {
    console.warn('Cache read failed [' + cacheKey + ']:', error instanceof Error ? error.message : 'Unknown error');
    cacheStats.misses++;
    return null;
  }
}

/**
 * Write to cache
 */
export async function setCache(
  cacheKey: string,
  value: ClassificationResult,
  options: { ttl?: number } = {}
): Promise<void> {
  const config = getCacheConfig();

  // If cache is disabled, return
  if (!config.enableCache) {
    return;
  }

  const filePath = getCacheFilePath(cacheKey);
  const ttl = options.ttl ?? config.defaultTtl;

  const entry: CacheEntry = {
    key: cacheKey,
    value: value,
    timestamp: Date.now(),
    ttl: ttl,
  };

  try {
    // Ensure directory exists
    await fs.ensureDir(config.cacheDir);
    await fs.writeFile(filePath, JSON.stringify(entry), 'utf-8');
    cacheStats.sets++;
  } catch (error) {
    console.warn('Cache write failed [' + cacheKey + ']:', error instanceof Error ? error.message : 'Unknown error');
  }
}

/**
 * Invalidate cache (delete specified cache key)
 */
export async function invalidateCache(cacheKey: string): Promise<void> {
  const filePath = getCacheFilePath(cacheKey);

  try {
    if (await fs.pathExists(filePath)) {
      await fs.remove(filePath);
      cacheStats.invalidations++;
    }
  } catch (error) {
    console.warn('Cache delete failed [' + cacheKey + ']:', error instanceof Error ? error.message : 'Unknown error');
  }
}

/**
 * Clear all cache
 */
export async function clearAllCache(): Promise<void> {
  const config = getCacheConfig();

  try {
    if (await fs.pathExists(config.cacheDir)) {
      const files = await fs.readdir(config.cacheDir);
      for (const file of files) {
        if (file.endsWith('.json')) {
          await fs.remove(path.join(config.cacheDir, file));
        }
      }
      cacheStats.invalidations += files.length;
    }
  } catch (error) {
    console.warn('Clear cache failed:', error instanceof Error ? error.message : 'Unknown error');
  }
}

/**
 * Get cache statistics
 */
export function getCacheStats(): CacheStats {
  return { ...cacheStats };
}

/**
 * Reset cache statistics
 */
export function resetCacheStats(): void {
  cacheStats.hits = 0;
  cacheStats.misses = 0;
  cacheStats.sets = 0;
  cacheStats.invalidations = 0;
}

/**
 * Batch get from cache
 */
export async function batchGetFromCache(
  keys: string[]
): Promise<Map<string, ClassificationResult>> {
  const results = new Map<string, ClassificationResult>();

  for (const key of keys) {
    const value = await getFromCache(key);
    if (value) {
      results.set(key, value);
    }
  }

  return results;
}

/**
 * Batch write to cache
 */
export async function batchSetCache(
  entries: Array<{ key: string; value: ClassificationResult; ttl?: number }>
): Promise<void> {
  for (const entry of entries) {
    await setCache(entry.key, entry.value, { ttl: entry.ttl });
  }
}

/**
 * Clean expired cache files
 */
export async function cleanExpiredCache(): Promise<number> {
  const config = getCacheConfig();
  let cleanedCount = 0;

  try {
    if (!(await fs.pathExists(config.cacheDir))) {
      return 0;
    }

    const files = await fs.readdir(config.cacheDir);

    for (const file of files) {
      if (!file.endsWith('.json')) continue;

      const filePath = path.join(config.cacheDir, file);

      try {
        const content = await fs.readFile(filePath, 'utf-8');
        const entry: CacheEntry = JSON.parse(content);

        if (isCacheExpired(entry)) {
          await fs.remove(filePath);
          cleanedCount++;
        }
      } catch {
        // Parse failed, delete the file
        await fs.remove(filePath);
        cleanedCount++;
      }
    }
  } catch (error) {
    console.warn('Clean expired cache failed:', error instanceof Error ? error.message : 'Unknown error');
  }

  return cleanedCount;
}

/**
 * Print cache statistics
 */
export function printCacheStats(): void {
  const stats = getCacheStats();
  const total = stats.hits + stats.misses;
  const hitRate = total > 0 ? ((stats.hits / total) * 100).toFixed(2) : '0.00';

  console.log('\n========== Cache Stats ==========');
  console.log('Hits: ' + stats.hits);
  console.log('Misses: ' + stats.misses);
  console.log('Sets: ' + stats.sets);
  console.log('Invalidations: ' + stats.invalidations);
  console.log('Hit Rate: ' + hitRate + '%');
  console.log('==============================');
}

export default {
  generateCacheKey,
  getFromCache,
  setCache,
  invalidateCache,
  clearAllCache,
  getCacheStats,
  resetCacheStats,
  batchGetFromCache,
  batchSetCache,
  cleanExpiredCache,
  printCacheStats,
};