import { useEffect, useMemo, useRef, useState } from "react";
import {
  hideNativeFlyout,
  listenNativeState,
  loadNativeConfig,
  loadNativeLog,
  loadNativeState,
  sendNativeAction,
} from "./bridge";
import { defaultConfig } from "./config";
import { t, type MessageKey } from "./i18n";
import { logFor } from "./logs";
import { isTauriRuntime, MockWingetEngine } from "./mock/engine";
import {
  activeQueueCount,
  formatBytesPerSecond,
  formatClock,
  heroIconFor,
  trayIconFor,
  waitingHeadline,
} from "./status";
import type {
  AppConfig,
  HistoryFilter,
  HistoryItem,
  QueueItem,
  ScenarioId,
  ThemeMode,
  UpdateState,
  ViewId,
  WaitingItem,
} from "./types";

const APP_COLORS: Record<string, string> = {
  "Mozilla.Firefox": "#E66000",
  "Google.Chrome": "#1A73E8",
  "Microsoft.VisualStudioCode": "#0078D4",
  "7zip.7zip": "#1F1F1F",
  "VideoLAN.VLC": "#FF8800",
  "Notepad++.Notepad++": "#6A9F3D",
};

function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

function readQuery(): {
  scenario: ScenarioId | null;
  theme: ThemeMode | null;
  view: ViewId | null;
  log: string | null;
  freeze: boolean;
  flyout: boolean | null;
} {
  const q = new URLSearchParams(window.location.search);
  const flyoutRaw = q.get("flyout");
  return {
    scenario: q.get("scenario") as ScenarioId | null,
    theme: q.get("theme") as ThemeMode | null,
    view: q.get("view") as ViewId | null,
    log: q.get("log"),
    freeze: q.get("freeze") === "1",
    flyout: flyoutRaw == null ? null : flyoutRaw !== "0",
  };
}

function resolveTheme(mode: ThemeMode): "dark" | "light" {
  if (mode === "dark" || mode === "light") return mode;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function taskbarClock(): string {
  return new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export default function App() {
  const query = useMemo(() => readQuery(), []);
  const native = isTauriRuntime();
  const engineRef = useRef<MockWingetEngine | null>(null);

  const [config, setConfig] = useState<AppConfig>(defaultConfig);
  const [state, setState] = useState<UpdateState | null>(null);
  const [view, setView] = useState<ViewId>(
    query.view ?? (query.scenario === "history-log" ? "history" : "updates"),
  );
  const [themeMode, setThemeMode] = useState<ThemeMode>(query.theme ?? "dark");
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [logItem, setLogItem] = useState<HistoryItem | QueueItem | null>(null);
  const [logText, setLogText] = useState("");
  const [copied, setCopied] = useState(false);
  const [flyoutOpen, setFlyoutOpen] = useState(query.flyout ?? true);
  const [clock, setClock] = useState(taskbarClock);

  useEffect(() => {
    document.documentElement.style.setProperty("--accent", config.branding.accentColor);
    document.documentElement.lang = "en";
    document.title = config.branding.appName;
    document.documentElement.classList.toggle("native-flyout", native);
  }, [config, native]);

  useEffect(() => {
    const applied = resolveTheme(themeMode);
    document.documentElement.classList.toggle("dark", applied === "dark");
  }, [themeMode]);

  useEffect(() => {
    const id = window.setInterval(() => setClock(taskbarClock()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (logItem) {
        setLogItem(null);
        return;
      }
      if (native) void hideNativeFlyout();
      else setFlyoutOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [logItem, native]);

  useEffect(() => {
    let unsub = () => undefined as void;
    let stopListen = () => undefined as void;

    async function boot() {
      if (native) {
        const cfg = await loadNativeConfig();
        setConfig(cfg);
        const current = await loadNativeState();
        if (current) setState(current);
        stopListen = await listenNativeState(setState);
        return;
      }
      const engine = new MockWingetEngine(query.scenario ?? "updating");
      engineRef.current = engine;
      unsub = engine.subscribe(setState);
      if ((query.scenario ?? "updating") === "updating" && !query.freeze) engine.startLiveProgress();
      if (query.scenario === "history-log" || query.log) {
        const pkg = query.log ?? "VideoLAN.VLC";
        const item = engine.state.history.find((h) => h.packageId === pkg) ?? engine.state.history[0];
        if (item) {
          setLogItem(item);
          setLogText(engine.getLog(item.packageId));
        }
      }
    }

    void boot();
    return () => {
      unsub();
      stopListen();
      engineRef.current?.stop();
    };
  }, [native, query.freeze, query.log, query.scenario]);

  const status = state?.overallStatus ?? "checking";
  const summary = (() => {
    if (!state) return t("checking");
    if (status === "checking") return t("checking");
    if (status === "updating") {
      const n = activeQueueCount(state.queue);
      return n === 1 ? t("updatingOne") : t("updatingN", { n: Math.max(n, 1) });
    }
    if (status === "waiting") return waitingHeadline(state.waiting, (k, v) => t(k, v));
    if (status === "error") return t("errorTitle");
    return t("upToDate");
  })();

  const summarySub = (() => {
    if (status === "up_to_date") return t("upToDateSub");
    if (status === "error") return t("errorSub");
    if (status === "waiting") return t("waitingTitle");
    return `${t("lastCheck")}: ${formatClock(state?.lastCheckAt ?? null)}`;
  })();

  async function openLog(item: HistoryItem | QueueItem) {
    setLogItem(item);
    setCopied(false);
    if (native) setLogText(await loadNativeLog(item.packageId));
    else setLogText(engineRef.current?.getLog(item.packageId) ?? logFor(item.packageId));
  }

  async function act(type: "defer" | "update_when_closed" | "check_now" | "pause", packageId?: string) {
    if (native) await sendNativeAction({ type, packageId });
    else engineRef.current?.dispatch({ type, packageId });
  }

  function applyScenario(id: ScenarioId) {
    engineRef.current?.applyScenario(id);
    setFlyoutOpen(true);
    if (id === "history-log") {
      setView("history");
      const item = engineRef.current?.state.history.find((h) => h.result === "failed");
      if (item) void openLog(item);
    } else if (id === "uptodate") {
      setView("updates");
      setLogItem(null);
    } else {
      setView("updates");
      setLogItem(null);
    }
  }

  const history = (state?.history ?? []).filter((h) => (filter === "all" ? true : h.result === filter));
  const appliedTheme = resolveTheme(themeMode);

  const flyout = (
    <section className="flyout" role="dialog" aria-label={config.branding.appName}>
      {logItem ? (
        <div className="log-pane">
          <header className="flyout-header">
            <button className="icon-btn" onClick={() => setLogItem(null)} aria-label={t("back")} title={t("back")}>
              ‹
            </button>
            <div className="header-copy">
              <strong>{t("logTitle")}</strong>
              <span>
                {logItem.name} · {t("exitCode")} {"exitCode" in logItem ? logItem.exitCode : 0}
              </span>
            </div>
            <button
              className="text-btn"
              onClick={async () => {
                await navigator.clipboard.writeText(logText);
                setCopied(true);
              }}
            >
              {copied ? t("copied") : t("copyLog")}
            </button>
          </header>
          <pre className="log-body">{logText}</pre>
        </div>
      ) : (
        <>
          <header className="flyout-header">
            <img src={heroIconFor(status)} alt="" width={28} height={28} />
            <div className="header-copy">
              <strong>{config.branding.appName}</strong>
              <span className="org-badge">{config.branding.orgBadge}</span>
            </div>
            <button
              className="icon-btn"
              onClick={() => setThemeMode(appliedTheme === "dark" ? "light" : "dark")}
              aria-label={appliedTheme === "dark" ? t("themeLight") : t("themeDark")}
              title={appliedTheme === "dark" ? t("themeLight") : t("themeDark")}
            >
              {appliedTheme === "dark" ? "☀" : "☾"}
            </button>
            <button className="icon-btn" onClick={() => void act("check_now")} aria-label={t("checkNow")} title={t("checkNow")}>
              ↻
            </button>
          </header>

          <div className="status-strip">
            <div className="status-title">{summary}</div>
            <div className="status-sub">{summarySub}</div>
          </div>

          <div className="seg-tabs" role="tablist">
            {(["updates", "history", "policy"] as ViewId[]).map((id) => (
              <button
                key={id}
                role="tab"
                aria-selected={view === id}
                className={`seg-tab ${view === id ? "active" : ""}`}
                onClick={() => setView(id)}
              >
                {id === "updates" ? t("tabUpdates") : id === "history" ? t("tabHistory") : t("tabPolicy")}
              </button>
            ))}
          </div>

          <div className="flyout-body">
            {view === "updates" && state && (
              <>
                {state.queue.length > 0 && (
                  <div className="stack">
                    {state.queue.map((item) => (
                      <QueueRow key={item.packageId} item={item} onLog={() => void openLog(item)} />
                    ))}
                  </div>
                )}
                {state.waiting.map((item) => (
                  <WaitingCard
                    key={item.packageId}
                    item={item}
                    onDefer={() => void act("defer", item.packageId)}
                    onWhenClosed={() => void act("update_when_closed", item.packageId)}
                  />
                ))}
                {status === "up_to_date" && (
                  <div className="policy-compact">
                    <PolicyRows config={config} state={state} />
                  </div>
                )}
                {state.queue.length === 0 && state.waiting.length === 0 && status !== "up_to_date" && (
                  <p className="empty">{t("queueEmpty")}</p>
                )}
              </>
            )}

            {view === "history" && state && (
              <>
                <div className="filter-row">
                  {(["all", "updated", "failed"] as HistoryFilter[]).map((id) => (
                    <button key={id} className={`chip ${filter === id ? "active" : ""}`} onClick={() => setFilter(id)}>
                      {id === "all" ? t("filterAll") : id === "updated" ? t("filterUpdated") : t("filterFailed")}
                    </button>
                  ))}
                </div>
                <div className="stack">
                  {history.length === 0 && <p className="empty">{t("historyEmpty")}</p>}
                  {history.map((item) => (
                    <button key={item.id} className="history-row" onClick={() => void openLog(item)}>
                      <AppMark id={item.packageId} name={item.name} />
                      <div className="row-copy">
                        <div className="app-name">{item.name}</div>
                        <div className="app-ver">
                          {t("versionArrow", { from: item.fromVersion, to: item.toVersion })}
                        </div>
                      </div>
                      <span className={`pill ${item.result === "updated" ? "ok" : item.result === "failed" ? "err" : ""}`}>
                        {item.result === "updated" ? t("resultUpdated") : item.result === "failed" ? t("resultFailed") : item.result}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {view === "policy" && state && (
              <div className="policy-compact">
                <p className="policy-lead">{t("settingsLead")}</p>
                <PolicyRows config={config} state={state} />
                <p className="empty">{t("neverKill")}</p>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );

  if (native) {
    return <div className="native-shell">{flyout}</div>;
  }

  return (
    <div className="preview-desktop">
      <div className="preview-wallpaper" />
      {flyoutOpen && flyout}

      <div className="demo-bar" role="toolbar" aria-label={t("demoBar")}>
        <span className="label">{t("demoBar")}</span>
        <button className="chip" onClick={() => { engineRef.current?.runUpdate(); setView("updates"); setLogItem(null); setFlyoutOpen(true); }}>{t("demoRun")}</button>
        <button className="chip" onClick={() => applyScenario("waiting")}>{t("demoWaiting")}</button>
        <button className="chip" onClick={() => applyScenario("error")}>{t("demoError")}</button>
        <button className="chip" onClick={() => applyScenario("history-log")}>{t("demoHistory")}</button>
        <button className="chip" onClick={() => applyScenario("uptodate")}>{t("demoClean")}</button>
      </div>

      <footer className="taskbar">
        <div className="taskbar-start" aria-hidden>
          <span className="start-orb" />
        </div>
        <div className="taskbar-tray">
          <span className="taskbar-clock">{clock}</span>
          <button
            className={`tray-btn ${flyoutOpen ? "open" : ""}`}
            onClick={() => setFlyoutOpen((open) => !open)}
            aria-label={config.branding.appName}
            title={config.branding.appName}
          >
            <img src={trayIconFor(status)} alt="" width={18} height={18} />
          </button>
        </div>
      </footer>
    </div>
  );
}

function AppMark({ id, name }: { id: string; name: string }) {
  return (
    <div className="app-mark" style={{ background: APP_COLORS[id] ?? "#5c5c5c" }}>
      {initials(name)}
    </div>
  );
}

function phaseLabel(item: QueueItem): string {
  const map: Record<string, MessageKey> = {
    queued: "phaseQueued",
    downloading: "phaseDownloading",
    installing: "phaseInstalling",
    completed: "phaseCompleted",
    failed: "phaseFailed",
    waiting_for_close: "phaseWaiting",
  };
  return t(map[item.status] ?? "phaseQueued");
}

function QueueRow({ item, onLog }: { item: QueueItem; onLog: () => void }) {
  const speed = formatBytesPerSecond(item.bytesPerSecond);
  return (
    <div className="queue-row">
      <AppMark id={item.packageId} name={item.name} />
      <div className="row-copy">
        <div className="row-top">
          <span className="app-name">{item.name}</span>
          <span className="pill info">{phaseLabel(item)}</span>
        </div>
        <div className="app-ver">
          {t("versionArrow", { from: item.currentVersion, to: item.availableVersion })}
          {speed ? ` · ${t("speed", { speed })}` : ""}
        </div>
        <div className="progress" aria-valuenow={item.progress} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${Math.max(item.progress, item.status === "queued" ? 0 : 4)}%` }} />
        </div>
      </div>
      {item.logFile && (
        <button className="text-btn" onClick={onLog}>{t("viewLog")}</button>
      )}
    </div>
  );
}

function WaitingCard({
  item,
  onDefer,
  onWhenClosed,
}: {
  item: WaitingItem;
  onDefer: () => void;
  onWhenClosed: () => void;
}) {
  return (
    <div className="wait-card">
      <img src="/tela/emblem-warning.svg" alt="" width={22} height={22} />
      <div className="row-copy">
        <div className="app-name">{item.name}</div>
        <div className="app-ver">
          {t("waitingBody", { from: item.currentVersion, to: item.availableVersion })}
        </div>
        {item.deferUntil && <div className="app-ver">{t("deferredUntil", { time: formatClock(item.deferUntil) })}</div>}
        <div className="wait-actions">
          <button className="btn primary" onClick={onWhenClosed}>{t("updateWhenClosed")}</button>
          <button className="btn" onClick={onDefer}>{t("deferHour")}</button>
        </div>
      </div>
    </div>
  );
}

function PolicyRows({ config, state }: { config: AppConfig; state: UpdateState }) {
  const list = config.policy.mode === "allowlist" ? config.policy.allowlist : config.policy.blocklist;
  const rows: Array<[string, string]> = [
    [t("schedule"), t("everyHours", { n: config.schedule.intervalHours })],
    [t("policyMode"), config.policy.mode === "allowlist" ? t("modeAllowlist") : t("modeBlocklist")],
    [config.policy.mode === "allowlist" ? t("allowlist") : t("blocklist"), list.length ? list.join(", ") : t("none")],
    [t("autoUpdate"), config.policy.autoUpdate ? t("on") : t("off")],
    [t("deferral"), t("deferralValue", { n: config.policy.deferralMinutes, m: config.policy.maxDeferralCount })],
    [t("lastSync"), formatClock(state.lastCheckAt)],
    [t("managedBy"), config.managedBy ?? t("managed")],
  ];
  return (
    <dl className="policy-list">
      {rows.map(([label, value]) => (
        <div key={label} className="policy-row">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
