import { createHash } from 'crypto';

export interface CodebaseIndexFreshnessInput {
  /** codebase_index.json 的 mtime */
  indexMtimeMs: number;
  /** compile_commands.json 的最新 mtime，没有时表示还没生成过编译数据库 */
  freshnessMarkerMtimeMs?: number;
  /** 当前 compile_commands.json 的内容哈希 */
  currentMarkerHash?: string;
  /** 上次确认索引与编译数据库一致时记下的内容哈希 */
  recordedMarkerHash?: string;
}

/**
 * 计算一组文件内容合并后的哈希。
 *
 * 用内容而不是 mtime 判断过期：scons 每次构建都会重写 compile_commands.json，
 * mtime 必然变新，但它记录的编译单元列表只有在增删文件或改编译选项时才真正变化。
 */
export function computeContentHash(contents: Array<string | undefined>): string {
  const hash = createHash('sha1');
  for (const content of contents) {
    hash.update(content ?? '');
    // 用分隔符避免 ["ab", "c"] 与 ["a", "bc"] 得到同一摘要
    hash.update('\u0000');
  }
  return hash.digest('hex');
}

/**
 * codebase_index.json 是否过期。
 *
 * - 没有 compile_commands.json 时无从比较，视为未过期；
 * - 索引比编译数据库新，未过期；
 * - 编译数据库的 mtime 更新但内容与上次索引时一致，说明只是被重写了一遍，仍未过期；
 * - 其余情况视为过期。
 */
export function isCodebaseIndexStale(input: CodebaseIndexFreshnessInput): boolean {
  const { indexMtimeMs, freshnessMarkerMtimeMs, currentMarkerHash, recordedMarkerHash } = input;
  if (freshnessMarkerMtimeMs === undefined) {
    return false;
  }
  if (freshnessMarkerMtimeMs <= indexMtimeMs) {
    return false;
  }
  if (currentMarkerHash && recordedMarkerHash && currentMarkerHash === recordedMarkerHash) {
    return false;
  }
  return true;
}
