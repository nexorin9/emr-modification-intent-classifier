/**
 * 文本差异提取引擎
 * 使用 diff 算法库提取两个文本之间的差异，返回结构化的差异对象
 */

import * as Diff from 'diff';

// 差异行信息
export interface DiffLine {
  lineNumber: number | null;
  content: string;
  type: 'added' | 'removed' | 'unchanged';
}

// 结构化差异结果
export interface TextDiff {
  addedLines: DiffLine[];      // 新增的行
  removedLines: DiffLine[];    // 删除的行
  changedLines: ChangedLine[]; // 修改的行（old → new）
  unchangedLines: DiffLine[];   // 未变化的行
  similarity: number;           // 相似度 0-1
  totalAdded: number;           // 新增行数
  totalRemoved: number;         // 删除行数
  totalChanged: number;         // 修改行数
}

// 修改行的详细信息
export interface ChangedLine {
  oldLineNumber: number | null;
  newLineNumber: number | null;
  oldContent: string;
  newContent: string;
}

// 修改幅度指标
export interface ChangeMagnitude {
  magnitude: number;           // 总体幅度 0-1
  addedRatio: number;          // 新增比例
  removedRatio: number;        // 删除比例
  changedRatio: number;        // 修改比例
  isSignificant: boolean;      // 是否为显著修改
}

// 上下文提取选项
export interface ContextOptions {
  before?: number;  // 变化前的行数
  after?: number;   // 变化后的行数
}

// 上下文差异结果
export interface ContextDiff {
  contextBefore: DiffLine[];
  changedLines: DiffLine[];
  contextAfter: DiffLine[];
  fullText: string;
}

/**
 * 计算两个文本之间的差异
 * @param oldText 原文本
 * @param newText 新文本
 * @returns 结构化的差异对象
 */
export function computeTextDiff(oldText: string, newText: string): TextDiff {
  // 处理空文本情况
  if (!oldText && !newText) {
    return {
      addedLines: [],
      removedLines: [],
      changedLines: [],
      unchangedLines: [],
      similarity: 1,
      totalAdded: 0,
      totalRemoved: 0,
      totalChanged: 0,
    };
  }

  if (!oldText) {
    const newLines = newText.split('\n');
    return {
      addedLines: newLines.map((content, idx) => ({
        lineNumber: idx + 1,
        content,
        type: 'added' as const,
      })),
      removedLines: [],
      changedLines: [],
      unchangedLines: [],
      similarity: 0,
      totalAdded: newLines.length,
      totalRemoved: 0,
      totalChanged: 0,
    };
  }

  if (!newText) {
    const oldLines = oldText.split('\n');
    return {
      addedLines: [],
      removedLines: oldLines.map((content, idx) => ({
        lineNumber: idx + 1,
        content,
        type: 'removed' as const,
      })),
      changedLines: [],
      unchangedLines: [],
      similarity: 0,
      totalAdded: 0,
      totalRemoved: oldLines.length,
      totalChanged: 0,
    };
  }

  // 使用 diff 库计算行级差异
  const diffResult = Diff.diffLines(oldText, newText);

  const addedLines: DiffLine[] = [];
  const removedLines: DiffLine[] = [];
  const unchangedLines: DiffLine[] = [];
  const changedLines: ChangedLine[] = [];

  let oldLineNum = 1;
  let newLineNum = 1;

  // 简化：标记删除后紧跟添加为修改
  const rawDiffs: Array<{ type: 'added' | 'removed' | 'unchanged'; content: string; oldNum?: number; newNum?: number }> = [];

  for (const part of diffResult) {
    const lines = part.value.split('\n');
    // 移除最后一个空元素（因为 split 会产生空串）
    if (lines[lines.length - 1] === '') {
      lines.pop();
    }

    for (const line of lines) {
      if (part.added) {
        rawDiffs.push({ type: 'added', content: line, newNum: newLineNum });
        newLineNum++;
      } else if (part.removed) {
        rawDiffs.push({ type: 'removed', content: line, oldNum: oldLineNum });
        oldLineNum++;
      } else {
        rawDiffs.push({ type: 'unchanged', content: line, oldNum: oldLineNum, newNum: newLineNum });
        oldLineNum++;
        newLineNum++;
      }
    }
  }

  // 识别 changedLines：删除后紧跟添加视为修改
  let i = 0;
  while (i < rawDiffs.length) {
    const current = rawDiffs[i];

    if (current.type === 'removed' && i + 1 < rawDiffs.length && rawDiffs[i + 1].type === 'added') {
      // 这是一对修改
      changedLines.push({
        oldLineNumber: current.oldNum ?? null,
        newLineNumber: rawDiffs[i + 1].newNum ?? null,
        oldContent: current.content,
        newContent: rawDiffs[i + 1].content,
      });
      i += 2;
    } else if (current.type === 'added') {
      addedLines.push({
        lineNumber: current.newNum ?? null,
        content: current.content,
        type: 'added',
      });
      i++;
    } else if (current.type === 'removed') {
      removedLines.push({
        lineNumber: current.oldNum ?? null,
        content: current.content,
        type: 'removed',
      });
      i++;
    } else {
      unchangedLines.push({
        lineNumber: current.oldNum ?? null,
        content: current.content,
        type: 'unchanged',
      });
      i++;
    }
  }

  // 计算相似度：使用字符级别的 diff 来计算相似度
  const charDiff = Diff.diffChars(oldText, newText);
  let sameChars = 0;
  let totalChars = 0;
  for (const part of charDiff) {
    totalChars += part.value.length;
    if (!part.added) {
      sameChars += part.value.length;
    }
  }
  const similarity = totalChars > 0 ? sameChars / totalChars : 1;

  return {
    addedLines,
    removedLines,
    changedLines,
    unchangedLines,
    similarity,
    totalAdded: addedLines.length,
    totalRemoved: removedLines.length,
    totalChanged: changedLines.length,
  };
}

/**
 * 计算修改幅度指标
 * @param diff 差异对象
 * @returns 修改幅度指标
 */
export function computeChangeMagnitude(diff: TextDiff): ChangeMagnitude {
  const totalLines = diff.addedLines.length + diff.removedLines.length +
                     diff.changedLines.length * 2 + diff.unchangedLines.length;

  if (totalLines === 0) {
    return {
      magnitude: 0,
      addedRatio: 0,
      removedRatio: 0,
      changedRatio: 0,
      isSignificant: false,
    };
  }

  const addedRatio = diff.addedLines.length / totalLines;
  const removedRatio = diff.removedLines.length / totalLines;
  const changedRatio = (diff.changedLines.length * 2) / totalLines;

  // 综合幅度考虑新增、删除和修改
  const magnitude = Math.min(1, addedRatio + removedRatio + changedRatio * 0.5);

  // 显著修改阈值：幅度超过 20% 或涉及删除关键内容
  const isSignificant = magnitude > 0.2 || diff.removedLines.length > 0;

  return {
    magnitude,
    addedRatio,
    removedRatio,
    changedRatio,
    isSignificant,
  };
}

/**
 * 提取修改周围的上下文
 * @param diff 差异对象
 * @param contextLines 上下文行数（前后各多少行）
 * @returns 带上下文的差异结果
 */
export function extractChangedContext(diff: TextDiff, contextLines: number = 3): ContextDiff {
  const contextBefore: DiffLine[] = [];
  const contextAfter: DiffLine[] = [];

  // 找到第一个变化的位置
  const allLines = [
    ...diff.removedLines.map(l => ({ ...l, sortNum: l.lineNumber ?? 0 })),
    ...diff.addedLines.map(l => ({ ...l, sortNum: l.lineNumber ?? 0 })),
    ...diff.changedLines.map(l => ({ oldLineNumber: l.oldLineNumber, newLineNumber: l.newLineNumber, sortNum: l.oldLineNumber ?? l.newLineNumber ?? 0 })),
  ].sort((a, b) => a.sortNum - b.sortNum);

  if (allLines.length === 0) {
    return {
      contextBefore: [],
      changedLines: [],
      contextAfter: [],
      fullText: '',
    };
  }

  const firstChangeLine = allLines[0].sortNum;
  const lastChangeLine = allLines[allLines.length - 1].sortNum;

  // 提取上下文前的行（从 unchangedLines 中取）
  const contextBeforeLines = diff.unchangedLines
    .filter(l => (l.lineNumber ?? 0) < firstChangeLine)
    .slice(-contextLines);

  // 提取上下文后的行（从 unchangedLines 中取）
  const contextAfterLines = diff.unchangedLines
    .filter(l => (l.lineNumber ?? 0) > lastChangeLine)
    .slice(0, contextLines);

  // 构建 changedLines 的 DiffLine 格式
  const changedDiffLines: DiffLine[] = [];

  for (const changed of diff.changedLines) {
    if (changed.oldLineNumber !== null) {
      changedDiffLines.push({
        lineNumber: changed.oldLineNumber,
        content: changed.oldContent,
        type: 'removed',
      });
    }
    if (changed.newLineNumber !== null) {
      changedDiffLines.push({
        lineNumber: changed.newLineNumber,
        content: changed.newContent,
        type: 'added',
      });
    }
  }

  for (const added of diff.addedLines) {
    changedDiffLines.push(added);
  }

  for (const removed of diff.removedLines) {
    changedDiffLines.push(removed);
  }

  // 排序
  changedDiffLines.sort((a, b) => (a.lineNumber ?? 0) - (b.lineNumber ?? 0));

  // 构建完整文本
  const fullText = [
    ...contextBeforeLines.map(l => l.content),
    ...changedDiffLines.map(l => (l.type === 'removed' ? '-' : '+') + l.content),
    ...contextAfterLines.map(l => l.content),
  ].join('\n');

  return {
    contextBefore: contextBeforeLines,
    changedLines: changedDiffLines,
    contextAfter: contextAfterLines,
    fullText,
  };
}

/**
 * 提取特定行号范围内的上下文
 * @param lines 所有行
 * @param centerLine 中心行号
 * @param range 范围（前后各多少行）
 * @returns 上下文行
 */
export function extractRangeContext(
  lines: DiffLine[],
  centerLine: number,
  range: number = 3
): DiffLine[] {
  return lines.filter(l => {
    const lineNum = l.lineNumber ?? 0;
    return lineNum >= centerLine - range && lineNum <= centerLine + range;
  });
}

/**
 * 生成差异摘要
 * @param diff 差异对象
 * @returns 人类可读的差异摘要
 */
export function generateDiffSummary(diff: TextDiff): string {
  const parts: string[] = [];

  if (diff.totalAdded > 0) {
    parts.push(`新增 ${diff.totalAdded} 行`);
  }
  if (diff.totalRemoved > 0) {
    parts.push(`删除 ${diff.totalRemoved} 行`);
  }
  if (diff.totalChanged > 0) {
    parts.push(`修改 ${diff.totalChanged} 行`);
  }

  if (parts.length === 0) {
    return '无变化';
  }

  parts.push(`相似度 ${(diff.similarity * 100).toFixed(1)}%`);

  return parts.join('，');
}

/**
 * 检测是否为可疑删除
 * 可疑删除特征：删除了关键医学信息
 */
export function isSuspiciousRemoval(diff: TextDiff): boolean {
  // 检测是否删除了关键内容
  const criticalPatterns = [
    /过敏/i,
    /晕厥/i,
    /消极|自杀/i,
    /抢救/i,
    /病危/i,
    /纠纷/i,
    /异常.*(ALT|AST|白细胞|血糖|血压)/i,
    /合并.*感染/i,
    /并发症/i,
    /副作用/i,
  ];

  for (const removed of diff.removedLines) {
    for (const pattern of criticalPatterns) {
      if (pattern.test(removed.content)) {
        return true;
      }
    }
  }

  // 检测是否修改了关键数值（使指标看起来正常）
  for (const changed of diff.changedLines) {
    // 检测数值被降低（如ALT从128改为80）
    const oldNums = changed.oldContent.match(/\d+\.?\d*/g);
    const newNums = changed.newContent.match(/\d+\.?\d*/g);

    if (oldNums && newNums && oldNums.length === newNums.length) {
      for (let i = 0; i < oldNums.length; i++) {
        const oldVal = parseFloat(oldNums[i]);
        const newVal = parseFloat(newNums[i]);
        // 如果旧值明显高于新值，且两者都是医学指标值
        if (oldVal > newVal * 1.5 && oldVal > 50) {
          return true;
        }
      }
    }
  }

  return false;
}
