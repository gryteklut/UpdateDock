import { defaultConfig } from "../config";
import { logFor } from "../logs";
import { deriveOverallStatus } from "../status";
import type {
  HistoryItem,
  QueueItem,
  ScenarioId,
  UpdateState,
  UserAction,
  WaitingItem,
} from "../types";

function iso(offsetMs = 0): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

function summarize(state: UpdateState): UpdateState["summary"] {
  return {
    pending: state.queue.filter((q) => q.status === "queued").length,
    updating: state.queue.filter((q) => q.status === "downloading" || q.status === "installing" || q.status === "completed").length,
    waiting: state.waiting.filter((item) => !item.hidden).length,
    updated: state.history.filter((h) => h.result === "updated").length,
    failed: state.history.filter((h) => h.result === "failed").length,
  };
}

function withDerived(state: UpdateState): UpdateState {
  const next = { ...state, generatedAt: iso(), summary: summarize(state) };
  next.overallStatus = deriveOverallStatus(next);
  return next;
}

const BASE_HISTORY: HistoryItem[] = [
  {
    id: "h-7zip",
    packageId: "7zip.7zip",
    name: "7-Zip",
    fromVersion: "24.08",
    toVersion: "24.09",
    result: "updated",
    startedAt: "2026-12-24T14:01:10.000Z",
    finishedAt: "2026-12-24T14:02:44.000Z",
    exitCode: 0,
    logFile: "7zip.7zip.log",
    message: "Successfully installed",
  },
  {
    id: "h-npp",
    packageId: "Notepad++.Notepad++",
    name: "Notepad++",
    fromVersion: "8.7.1",
    toVersion: "8.7.5",
    result: "updated",
    startedAt: "2026-12-24T14:00:02.000Z",
    finishedAt: "2026-12-24T14:01:08.000Z",
    exitCode: 0,
    logFile: "Notepad++.Notepad++.log",
    message: "Successfully installed",
  },
  {
    id: "h-vlc",
    packageId: "VideoLAN.VLC",
    name: "VLC media player",
    fromVersion: "3.0.21",
    toVersion: "3.0.22",
    result: "failed",
    startedAt: "2026-12-23T09:12:03.000Z",
    finishedAt: "2026-12-23T09:13:41.000Z",
    exitCode: 1603,
    logFile: "VideoLAN.VLC.log",
    message: "Installer failed with exit code: 1603",
  },
  {
    id: "h-chrome-old",
    packageId: "Google.Chrome",
    name: "Google Chrome",
    fromVersion: "130.0.6723.117",
    toVersion: "131.0.6778.86",
    result: "updated",
    startedAt: "2026-12-20T07:44:11.000Z",
    finishedAt: "2026-12-20T07:46:02.000Z",
    exitCode: 0,
    logFile: "Google.Chrome.log",
    message: "Successfully installed",
  },
];

function chromeWaiting(): WaitingItem {
  return {
    packageId: "Google.Chrome",
    name: "Google Chrome",
    currentVersion: "131.0.6778.86",
    availableVersion: "132.0.6834.84",
    processNames: ["chrome"],
    deferUntil: iso(60 * 60 * 1000),
    deferCount: 0,
    updateWhenClosed: false,
    hidden: true,
  };
}

function firefoxDownloading(progress = 62): QueueItem {
  return {
    packageId: "Mozilla.Firefox",
    name: "Mozilla Firefox",
    currentVersion: "133.0",
    availableVersion: "134.0",
    status: "downloading",
    progress,
    phase: "downloading",
    bytesPerSecond: 4_823_449,
    logFile: "Mozilla.Firefox.log",
  };
}

function vscodeQueued(): QueueItem {
  return {
    packageId: "Microsoft.VisualStudioCode",
    name: "Visual Studio Code",
    currentVersion: "1.96.2",
    availableVersion: "1.96.4",
    status: "queued",
    progress: 0,
    phase: "queued",
    bytesPerSecond: null,
    logFile: null,
  };
}

export function scenarioState(id: ScenarioId): UpdateState {
  const base: UpdateState = {
    schemaVersion: 1,
    generatedAt: iso(),
    machine: "CONTOSO-LT-014",
    overallStatus: "up_to_date",
    lastCheckAt: iso(-90_000),
    lastSuccessAt: "2026-12-24T14:02:44.000Z",
    wingetPath:
      "C:\\Program Files\\WindowsApps\\Microsoft.DesktopAppInstaller_1.9.25200.0_x64__8wekyb3d8bbwe\\winget.exe",
    engine: defaultConfig.engine ?? "wau",
    policySnapshot: {
      engine: defaultConfig.engine ?? "wau",
      mode: defaultConfig.policy.mode,
      managedBy: defaultConfig.managedBy,
      notificationLevel: defaultConfig.wau?.notificationLevel ?? "None",
      updatesInterval: defaultConfig.wau?.updatesInterval ?? "Daily",
      updatesAtLogon: defaultConfig.wau?.updatesAtLogon ?? true,
      excluded: defaultConfig.wau?.excluded ?? [],
      toastsSilenced: defaultConfig.wau?.toastsSilenced ?? true,
    },
    queue: [],
    waiting: [],
    history: [...BASE_HISTORY],
    summary: { pending: 0, updating: 0, waiting: 0, updated: 0, failed: 0 },
  };

  if (id === "updating" || id === "waiting") {
    base.queue = [firefoxDownloading(id === "waiting" ? 100 : 62), vscodeQueued()];
    if (id === "waiting") {
      base.queue[0] = { ...base.queue[0], status: "installing", phase: "installing", progress: 88, bytesPerSecond: null };
    }
    base.waiting = [chromeWaiting()];
    base.overallStatus = "updating";
  } else if (id === "error") {
    base.queue = [
      {
        packageId: "VideoLAN.VLC",
        name: "VLC media player",
        currentVersion: "3.0.21",
        availableVersion: "3.0.22",
        status: "failed",
        progress: 100,
        phase: "failed",
        bytesPerSecond: null,
        logFile: "VideoLAN.VLC.log",
      },
    ];
    base.overallStatus = "error";
  } else if (id === "history-log") {
    base.overallStatus = "up_to_date";
  } else {
    base.overallStatus = "up_to_date";
  }

  return withDerived(base);
}

export class MockWingetEngine {
  state: UpdateState;
  logs = new Map<string, string>();
  private timer: number | null = null;
  private finishTimer: number | null = null;
  private installTicks = 0;
  private listeners = new Set<(state: UpdateState) => void>();

  constructor(initial: ScenarioId = "updating") {
    this.state = scenarioState(initial);
    this.seedLogs();
  }

  subscribe(fn: (state: UpdateState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  getLog(packageId: string): string {
    return this.logs.get(packageId) ?? logFor(packageId);
  }

  applyScenario(id: ScenarioId) {
    this.stop();
    this.state = scenarioState(id);
    this.seedLogs();
    this.emit();
    if (id === "updating") this.startLiveProgress();
  }

  startLiveProgress() {
    this.stop();
    this.timer = window.setInterval(() => this.tick(), 280);
  }

  stop() {
    if (this.timer != null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    if (this.finishTimer != null) {
      window.clearTimeout(this.finishTimer);
      this.finishTimer = null;
    }
    this.installTicks = 0;
  }

  runUpdate() {
    this.applyScenario("updating");
    this.state = withDerived({
      ...this.state,
      queue: [firefoxDownloading(8), vscodeQueued()],
      waiting: [chromeWaiting()],
      overallStatus: "updating",
    });
    this.emit();
    this.startLiveProgress();
  }

  dispatch(action: UserAction) {
    if (action.type === "check_now") {
      this.runUpdate();
      return;
    }
    if (action.type === "pause") {
      this.stop();
      return;
    }
    if (!action.packageId) return;
    if (action.type === "defer") {
      this.state = withDerived({
        ...this.state,
        waiting: this.state.waiting.map((w) =>
          w.packageId === action.packageId
            ? {
                ...w,
                deferUntil: iso(60 * 60 * 1000),
                deferCount: w.deferCount + 1,
                updateWhenClosed: false,
              }
            : w,
        ),
      });
      this.emit();
    }
    if (action.type === "update_when_closed") {
      this.state = withDerived({
        ...this.state,
        waiting: this.state.waiting.map((w) =>
          w.packageId === action.packageId ? { ...w, updateWhenClosed: true, deferUntil: null } : w,
        ),
      });
      this.emit();
    }
  }

  private tick() {
    const queue = this.state.queue.map((item) => ({ ...item }));
    const current = queue.find((q) => q.status === "downloading" || q.status === "installing");
    if (!current) {
      if (queue.some((q) => q.status === "completed") || this.finishTimer != null) return;
      const next = queue.find((q) => q.status === "queued");
      if (next) {
        next.status = "downloading";
        next.phase = "downloading";
        next.progress = 4;
        next.bytesPerSecond = 3_200_000 + Math.round(Math.random() * 1_800_000);
        this.installTicks = 0;
        this.state = withDerived({ ...this.state, queue, overallStatus: "updating" });
        this.emit();
        return;
      }
      this.stop();
      const remainingWaiting = this.state.waiting.filter((item) => !item.hidden);
      this.state = withDerived({
        ...this.state,
        queue: [],
        overallStatus: remainingWaiting.length ? "waiting" : "up_to_date",
        lastSuccessAt: iso(),
      });
      this.emit();
      return;
    }

    if (current.status === "downloading") {
      current.progress = Math.min(100, current.progress + 3 + Math.random() * 4);
      current.bytesPerSecond = 3_400_000 + Math.round(Math.random() * 2_200_000);
      if (current.progress >= 100) {
        current.status = "installing";
        current.phase = "installing";
        current.progress = 100;
        current.bytesPerSecond = null;
        this.installTicks = 0;
      }
    } else if (current.status === "installing") {
      current.progress = 100;
      this.installTicks += 1;
      if (this.installTicks < 5) {
        this.state = withDerived({ ...this.state, queue, overallStatus: "updating" });
        this.emit();
        return;
      }
      current.status = "completed";
      current.phase = "completed";
      this.state = withDerived({ ...this.state, queue, overallStatus: "updating" });
      this.emit();
      const packageId = current.packageId;
      this.finishTimer = window.setTimeout(() => this.settleCompleted(packageId), 780);
      return;
    }

    this.state = withDerived({ ...this.state, queue, overallStatus: "updating" });
    this.emit();
  }

  private settleCompleted(packageId: string) {
    this.finishTimer = null;
    const current = this.state.queue.find((item) => item.packageId === packageId);
    if (!current) return;
    const finished: HistoryItem = {
      id: `h-${current.packageId}-${Date.now()}`,
      packageId: current.packageId,
      name: current.name,
      fromVersion: current.currentVersion,
      toVersion: current.availableVersion,
      result: "updated",
      startedAt: iso(-20_000),
      finishedAt: iso(),
      exitCode: 0,
      logFile: `${current.packageId}.log`,
      message: "Successfully installed",
    };
    this.logs.set(current.packageId, logFor(current.packageId));
    const rest = this.state.queue.filter((item) => item.packageId !== packageId);
    this.installTicks = 0;
    if (rest.length === 0) {
      const remainingWaiting = this.state.waiting.filter((item) => !item.hidden);
      this.stop();
      this.state = withDerived({
        ...this.state,
        queue: [],
        history: [finished, ...this.state.history],
        overallStatus: remainingWaiting.length ? "waiting" : "up_to_date",
        lastSuccessAt: iso(),
      });
      this.emit();
      return;
    }
    this.state = withDerived({
      ...this.state,
      queue: rest,
      history: [finished, ...this.state.history],
      lastSuccessAt: iso(),
    });
    this.emit();
    this.startLiveProgress();
  }

  private seedLogs() {
    for (const item of [...this.state.history, ...this.state.queue]) {
      this.logs.set(item.packageId, logFor(item.packageId));
    }
    this.logs.set("Google.Chrome", logFor("Google.Chrome"));
  }

  private emit() {
    for (const fn of this.listeners) fn(this.state);
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}
