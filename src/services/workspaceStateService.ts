import * as vscode from 'vscode';
import { createHash } from 'crypto';

/**
 * 工作区状态的类型定义
 * 这些状态是每个工作区独立的，不会在设置 UI 中显示
 */
export interface WorkspaceState {
  // 当前选择的 Board/芯片模组
  defaultChipModule?: string;
  // 当前选择的串口
  selectedSerialPort?: string;
  // 串口监视器选择的日志串口
  monitorSerialPort?: string;
  // 下载波特率
  downloadBaudRate?: number;
  // 监视波特率
  monitorBaudRate?: number;
  // 当前激活的 SDK 路径
  currentSdkPath?: string;
  // 打开工作区时是否自动激活 SDK 环境（未设置时由工作区类型决定默认值）
  sdkEnvironmentAutoActivate?: boolean;
  // 编译线程数
  numThreads?: number;
  // workflow shell step 授权缓存（key: workflowRef:stepIndex:commandFingerprint）
  workflowShellApprovals?: Record<string, true>;
  // 串口监视器是否显示时间戳
  serialMonitorShowTimestamp?: boolean;
  // 串口监视器是否渲染 VT-100/ANSI 颜色
  serialMonitorRenderAnsi?: boolean;
  // sftool 外部 stub bin 路径
  sftoolStubPath?: string;
  // sftool stub_config JSON 路径
  sftoolStubConfigPath?: string;
  // Flash 是否以 sftool 兼容模式运行
  flashCompatibilityMode?: boolean;
  // 生成 codebase_index.json 时 compile_commands.json 的内容哈希（key: 构建目录相对路径）
  codebaseIndexMarkerHashes?: Record<string, string>;
}

// 工作区状态的 key 常量
export const WORKSPACE_STATE_KEYS = {
  DEFAULT_CHIP_MODULE: 'defaultChipModule',
  SELECTED_SERIAL_PORT: 'selectedSerialPort',
  MONITOR_SERIAL_PORT: 'monitorSerialPort',
  DOWNLOAD_BAUD_RATE: 'downloadBaudRate',
  MONITOR_BAUD_RATE: 'monitorBaudRate',
  CURRENT_SDK_PATH: 'currentSdkPath',
  SDK_ENVIRONMENT_AUTO_ACTIVATE: 'sdkEnvironmentAutoActivate',
  NUM_THREADS: 'numThreads',
  WORKFLOW_SHELL_APPROVALS: 'workflowShellApprovals',
  SERIAL_MONITOR_SHOW_TIMESTAMP: 'serialMonitorShowTimestamp',
  SERIAL_MONITOR_RENDER_ANSI: 'serialMonitorRenderAnsi',
  SFTOOL_STUB_PATH: 'sftoolStubPath',
  SFTOOL_STUB_CONFIG_PATH: 'sftoolStubConfigPath',
  FLASH_COMPATIBILITY_MODE: 'flashCompatibilityMode',
  CODEBASE_INDEX_MARKER_HASHES: 'codebaseIndexMarkerHashes',
} as const;

// 默认值
const DEFAULT_VALUES: Required<WorkspaceState> = {
  defaultChipModule: '',
  selectedSerialPort: '',
  monitorSerialPort: '',
  downloadBaudRate: 1000000,
  monitorBaudRate: 1000000,
  currentSdkPath: '',
  sdkEnvironmentAutoActivate: false,
  numThreads: 8,
  workflowShellApprovals: {},
  serialMonitorShowTimestamp: true,
  serialMonitorRenderAnsi: true,
  sftoolStubPath: '',
  sftoolStubConfigPath: '',
  flashCompatibilityMode: false,
  codebaseIndexMarkerHashes: {},
};

/**
 * 工作区状态服务
 * 用于管理每个工作区独立的运行时状态
 * 这些状态不会出现在 settings.json 中，避免多窗口配置干扰
 */
export class WorkspaceStateService {
  private static instance: WorkspaceStateService;
  private context: vscode.ExtensionContext | null = null;
  private readonly _onDidChangeState = new vscode.EventEmitter<{
    key: keyof WorkspaceState;
    value: WorkspaceState[keyof WorkspaceState] | undefined;
  }>();
  public readonly onDidChangeState = this._onDidChangeState.event;

  private constructor() {}

  public static getInstance(): WorkspaceStateService {
    if (!WorkspaceStateService.instance) {
      WorkspaceStateService.instance = new WorkspaceStateService();
    }
    return WorkspaceStateService.instance;
  }

  /**
   * 初始化服务，必须在扩展激活时调用
   */
  public initialize(context: vscode.ExtensionContext): void {
    this.context = context;
  }

  /**
   * 确保服务已初始化
   */
  private ensureInitialized(): vscode.ExtensionContext {
    if (!this.context) {
      throw new Error('WorkspaceStateService not initialized. Call initialize() first.');
    }
    return this.context;
  }

  /**
   * 获取工作区状态值
   */
  public get<K extends keyof WorkspaceState>(key: K): WorkspaceState[K] {
    const context = this.ensureInitialized();
    const value = context.workspaceState.get<WorkspaceState[K]>(key);
    return value !== undefined ? value : DEFAULT_VALUES[key];
  }

  /**
   * 设置工作区状态值
   */
  public async set<K extends keyof WorkspaceState>(key: K, value: WorkspaceState[K]): Promise<void> {
    const context = this.ensureInitialized();
    await context.workspaceState.update(key, value);
    this._onDidChangeState.fire({ key, value });
  }

  /**
   * 获取所有工作区状态
   */
  public getAll(): WorkspaceState {
    return {
      defaultChipModule: this.get('defaultChipModule'),
      selectedSerialPort: this.get('selectedSerialPort'),
      monitorSerialPort: this.get('monitorSerialPort'),
      downloadBaudRate: this.get('downloadBaudRate'),
      monitorBaudRate: this.get('monitorBaudRate'),
      currentSdkPath: this.get('currentSdkPath'),
      sdkEnvironmentAutoActivate: this.get('sdkEnvironmentAutoActivate'),
      numThreads: this.get('numThreads'),
      workflowShellApprovals: this.get('workflowShellApprovals'),
      serialMonitorShowTimestamp: this.get('serialMonitorShowTimestamp'),
      serialMonitorRenderAnsi: this.get('serialMonitorRenderAnsi'),
      sftoolStubPath: this.get('sftoolStubPath'),
      sftoolStubConfigPath: this.get('sftoolStubConfigPath'),
      flashCompatibilityMode: this.get('flashCompatibilityMode'),
      codebaseIndexMarkerHashes: this.get('codebaseIndexMarkerHashes'),
    };
  }

  /**
   * 清除指定的工作区状态
   */
  public async clear<K extends keyof WorkspaceState>(key: K): Promise<void> {
    const context = this.ensureInitialized();
    await context.workspaceState.update(key, undefined);
    this._onDidChangeState.fire({ key, value: undefined });
  }

  /**
   * 清除所有工作区状态
   */
  public async clearAll(): Promise<void> {
    const keys = Object.keys(WORKSPACE_STATE_KEYS) as Array<keyof typeof WORKSPACE_STATE_KEYS>;
    for (const key of keys) {
      await this.clear(WORKSPACE_STATE_KEYS[key] as keyof WorkspaceState);
    }
  }

  // ============ 便捷的 getter/setter 方法 ============

  // defaultChipModule
  public getDefaultChipModule(): string {
    return this.get('defaultChipModule') || '';
  }

  public async setDefaultChipModule(value: string): Promise<void> {
    await this.set('defaultChipModule', value);
  }

  // selectedSerialPort
  public getSelectedSerialPort(): string {
    return this.get('selectedSerialPort') || '';
  }

  public async setSelectedSerialPort(value: string): Promise<void> {
    await this.set('selectedSerialPort', value);
  }

  // monitorSerialPort
  public getMonitorSerialPort(): string {
    return this.get('monitorSerialPort') || '';
  }

  public async setMonitorSerialPort(value: string): Promise<void> {
    await this.set('monitorSerialPort', value);
  }

  // downloadBaudRate
  public getDownloadBaudRate(): number {
    return this.get('downloadBaudRate') || DEFAULT_VALUES.downloadBaudRate;
  }

  public async setDownloadBaudRate(value: number): Promise<void> {
    await this.set('downloadBaudRate', value);
  }

  // monitorBaudRate
  public getMonitorBaudRate(): number {
    return this.get('monitorBaudRate') || DEFAULT_VALUES.monitorBaudRate;
  }

  public async setMonitorBaudRate(value: number): Promise<void> {
    await this.set('monitorBaudRate', value);
  }

  // currentSdkPath
  public getCurrentSdkPath(): string {
    return this.get('currentSdkPath') || '';
  }

  public async setCurrentSdkPath(value: string): Promise<void> {
    await this.set('currentSdkPath', value);
  }

  // sdkEnvironmentAutoActivate
  public getSdkEnvironmentAutoActivateOverride(): boolean | undefined {
    const context = this.ensureInitialized();
    return context.workspaceState.get<boolean>('sdkEnvironmentAutoActivate');
  }

  public getSdkEnvironmentAutoActivate(defaultValue: boolean): boolean {
    return this.getSdkEnvironmentAutoActivateOverride() ?? defaultValue;
  }

  public async setSdkEnvironmentAutoActivate(value: boolean): Promise<void> {
    await this.set('sdkEnvironmentAutoActivate', value);
  }

  // numThreads
  public getNumThreads(): number {
    return this.get('numThreads') || DEFAULT_VALUES.numThreads;
  }

  public async setNumThreads(value: number): Promise<void> {
    await this.set('numThreads', value);
  }

  // workflowShellApprovals
  public getWorkflowShellApprovals(): Record<string, true> {
    return this.get('workflowShellApprovals') || {};
  }

  public async setWorkflowShellApprovals(value: Record<string, true>): Promise<void> {
    await this.set('workflowShellApprovals', value);
  }

  public buildWorkflowShellApprovalKey(workflowRef: string, stepIndex: number, commandTemplate: string): string {
    const fingerprint = createHash('sha256').update(commandTemplate).digest('hex').slice(0, 16);
    return `${workflowRef}:${stepIndex}:${fingerprint}`;
  }

  public isWorkflowShellApproved(approvalKey: string): boolean {
    const approvals = this.getWorkflowShellApprovals();
    return approvals[approvalKey] === true;
  }

  public async approveWorkflowShell(approvalKey: string): Promise<void> {
    const approvals = this.getWorkflowShellApprovals();
    approvals[approvalKey] = true;
    await this.setWorkflowShellApprovals(approvals);
  }

  // serialMonitorShowTimestamp
  public getSerialMonitorShowTimestamp(): boolean {
    return this.get('serialMonitorShowTimestamp') ?? DEFAULT_VALUES.serialMonitorShowTimestamp;
  }

  public async setSerialMonitorShowTimestamp(value: boolean): Promise<void> {
    await this.set('serialMonitorShowTimestamp', value);
  }

  // serialMonitorRenderAnsi
  public getSerialMonitorRenderAnsi(): boolean {
    return this.get('serialMonitorRenderAnsi') ?? DEFAULT_VALUES.serialMonitorRenderAnsi;
  }

  public async setSerialMonitorRenderAnsi(value: boolean): Promise<void> {
    await this.set('serialMonitorRenderAnsi', value);
  }

  // sftoolStubPath
  public getSftoolStubPath(): string {
    return this.get('sftoolStubPath') || '';
  }

  public async setSftoolStubPath(value: string): Promise<void> {
    await this.set('sftoolStubPath', value);
  }

  public async clearSftoolStubPath(): Promise<void> {
    await this.clear('sftoolStubPath');
  }

  // sftoolStubConfigPath
  public getSftoolStubConfigPath(): string {
    return this.get('sftoolStubConfigPath') || '';
  }

  public async setSftoolStubConfigPath(value: string): Promise<void> {
    await this.set('sftoolStubConfigPath', value);
  }

  public async clearSftoolStubConfigPath(): Promise<void> {
    await this.clear('sftoolStubConfigPath');
  }

  // flashCompatibilityMode
  public getFlashCompatibilityMode(): boolean {
    return this.get('flashCompatibilityMode') ?? DEFAULT_VALUES.flashCompatibilityMode;
  }

  public async setFlashCompatibilityMode(value: boolean): Promise<void> {
    await this.set('flashCompatibilityMode', value);
  }
}
