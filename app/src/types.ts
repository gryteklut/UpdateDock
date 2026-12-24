export type OverallStatus = "up_to_date" | "checking" | "updating" | "waiting" | "error";
export type QueueStatus =
  | "queued"
  | "downloading"
  | "installing"
  | "completed"
  | "failed"
  | "waiting_for_close";
export type HistoryResult = "updated" | "failed" | "skipped" | "deferred";
export type ThemeMode = "system" | "dark" | "light";
export type ScenarioId = "updating" | "waiting" | "error" | "uptodate" | "history-log";

export interface Branding {
  appName: string;
  orgName: string;
  orgBadge: string;
  accentColor: string;
}

export interface Policy {
  mode: "allowlist" | "blocklist";
  allowlist: string[];
  blocklist: string[];
  autoUpdate: boolean;
  deferralMinutes: number;
  maxDeferralCount: number;
  hiddenDeferral?: boolean;
  killRunningApps: boolean;
}

export interface Schedule {
  intervalHours: number;
  runAtStartup: boolean;
  quietHours: { enabled: boolean; start: string; end: string };
}

export type EngineId = "wau" | "standalone";

export interface WauConfig {
  scheduleLabel: string;
  notificationLevel: string;
  toastsSilenced: boolean;
  excluded: string[];
  included?: string[];
  listPath?: string | null;
  updatesInterval?: string;
  updatesAtLogon?: boolean;
}

export interface AppConfig {
  schemaVersion: number;
  branding: Branding;
  schedule: Schedule;
  policy: Policy;
  ui?: { theme?: ThemeMode };
  managedBy?: string;
  engine?: EngineId;
  silenceWauToasts?: boolean;
  centralConfigUrl?: string | null;
  wau?: WauConfig;
}

export interface QueueItem {
  packageId: string;
  name: string;
  currentVersion: string;
  availableVersion: string;
  status: QueueStatus;
  progress: number;
  phase: string;
  bytesPerSecond: number | null;
  logFile: string | null;
}

export interface WaitingItem {
  packageId: string;
  name: string;
  currentVersion: string;
  availableVersion: string;
  processNames: string[];
  deferUntil: string | null;
  deferCount: number;
  updateWhenClosed: boolean;
  hidden?: boolean;
}

export interface HistoryItem {
  id: string;
  packageId: string;
  name: string;
  fromVersion: string;
  toVersion: string;
  result: HistoryResult;
  startedAt: string;
  finishedAt: string;
  exitCode: number;
  logFile: string | null;
  message: string | null;
}

export interface UpdateState {
  schemaVersion: number;
  generatedAt: string;
  machine?: string;
  engine?: EngineId;
  overallStatus: OverallStatus;
  lastCheckAt: string | null;
  lastSuccessAt: string | null;
  wingetPath: string | null;
  policySnapshot?: Record<string, unknown>;
  queue: QueueItem[];
  waiting: WaitingItem[];
  history: HistoryItem[];
  summary: {
    pending: number;
    updating: number;
    waiting: number;
    updated: number;
    failed: number;
  };
}

export interface UserAction {
  type: "defer" | "update_when_closed" | "check_now" | "pause";
  packageId?: string;
}
