/**
 * 构建流水线的判定工具。
 *
 * 这些判定原本散落在 BuildTaskService / SdkDependencyExplorerManager 里，抽出来后可以在不依赖
 * vscode 模块的情况下做单元测试。
 */

export type FinishedBuildStatus = 'succeeded' | 'failed';

export interface FinishedBuildInfo {
  /** 任务名，通常为 TASK_NAMES.BUILD */
  taskName?: string;
  status: FinishedBuildStatus;
  finishedAt?: string;
}

export interface AutoGenerateGateInput {
  /** 依赖索引快照是否请求自动生成 */
  shouldAutoGenerate: boolean;
  /** 依赖索引快照给出的自动生成键，为空时表示无需生成 */
  autoGenerateKey?: string;
  /** compile_commands.json 的 mtime，用于判断过期标记来自哪一次构建 */
  freshnessMarkerMtimeMs?: number;
  /** 是否还有 Build 任务在排队或运行 */
  hasPendingBuild: boolean;
  /** 最近一次 Build 失败的时间戳；为 undefined 表示最近一次构建成功或尚未构建 */
  lastBuildFailedAt?: number;
}

/**
 * 队首任务出队前是否应跳过。
 *
 * 带 skipIfPreviousBuildFailed 的任务（如生成 codebase_index.json）排在上一次构建失败之后时不再执行：
 * 这类任务不编译源码，失败构建后照样能退出 0，反而会把构建失败掩盖掉。
 */
export function shouldSkipQueuedTask(
  skipIfPreviousBuildFailed: boolean | undefined,
  previousBuild?: FinishedBuildInfo
): boolean {
  return skipIfPreviousBuildFailed === true && previousBuild?.status === 'failed';
}

/**
 * 是否应自动生成 codebase_index.json。
 *
 * - 构建排队或运行中不触发，避免每次构建都额外跑一次 scons --target=json；
 * - 构建失败后不触发，除非 compile_commands.json 又被更新（例如在终端里手动构建成功，
 *   此时 mtime 晚于失败时刻，说明过期来自一次我们没看到的构建）。
 */
export function shouldAutoGenerateCodebaseIndex(input: AutoGenerateGateInput): boolean {
  if (!input.shouldAutoGenerate || !input.autoGenerateKey) {
    return false;
  }
  if (input.hasPendingBuild) {
    return false;
  }
  if (input.lastBuildFailedAt !== undefined) {
    const markerMtimeMs = input.freshnessMarkerMtimeMs;
    if (markerMtimeMs === undefined || markerMtimeMs <= input.lastBuildFailedAt) {
      return false;
    }
  }
  return true;
}
