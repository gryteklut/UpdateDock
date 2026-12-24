import { useEffect, useMemo, useRef, useState } from "react";
import { listenNativeState, loadNativeConfig, loadNativeLog, loadNativeState, sendNativeAction } from "./bridge";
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
  Language,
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

function readQuery(): { scenario: ScenarioId | null; theme: ThemeMode | null; view: ViewId | null; lang: Language | null; log: string | null; freeze: boolean } {
  const q = new URLSearchParams(window.location.search);
  const scenario = q.get("scenario") as ScenarioId | null;
  const theme = q.get("theme") as ThemeMode | null;
  const view = q.get("view") as ViewId | null;
  const lang = q.get("lang") as Language | null;
  return { scenario, theme, view, lang, log: q.get("log"), freeze: q.get("freeze") === "1" };
}

function resolveTheme(mode: ThemeMode): "dark" | "light" {
  if (mode === "dark" || mode === "light") return mode;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export default function App() {
  const query = useMemo(() => readQuery(), []);
  const native = isTauriRuntime();
  const engineRef = useRef<MockWingetEngine | null>(null);

  const [config, setConfig] = useState<AppConfig>(defaultConfig);
  const [state, setState] = useState<UpdateState | null>(null);
  const [view, setView] = useState<ViewId>(query.view ?? (query.scenario === "history-log" ? "history" : query.scenario === "uptodate" ? "updates" : "updates"));
  const [lang, setLang] = useState<Language>(query.lang ?? "nb");
  const [themeMode, setThemeMode] = useState<ThemeMode>(query.theme ?? "dark");
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [logItem, setLogItem] = useState<HistoryItem | QueueItem | null>(null);
  const [logText, setLogText] = useState("");
  const [copied, setCopied] = useState(false);

  const tr = (key: MessageKey, vars?: Record<string, string | number>) => t(lang, key, vars);

  useEffect(() => {
    document.documentElement.style.setProperty("--accent", config.branding.accentColor);
    document.documentElement.lang = lang === "nb" ? "nb" : "en";
    document.title = config.branding.appName;
  }, [config, lang]);

  useEffect(() => {
    const applied = resolveTheme(themeMode);
    document.documentElement.classList.toggle("dark", applied === "dark");
  }, [themeMode]);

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
  const heroTitle = (() => {
    if (!state) return tr("checking");
    if (status === "checking") return tr("checking");
    if (status === "updating") {
      const n = activeQueueCount(state.queue);
      return n === 1 ? tr("updatingOne") : tr("updatingN", { n: Math.max(n, 1) });
    }
    if (status === "waiting") return waitingHeadline(state.waiting, (k, v) => tr(k, v));
    if (status === "error") return tr("errorTitle");
    return tr("upToDate");
  })();

  const heroSub = (() => {
    if (status === "up_to_date") return tr("upToDateSub");
    if (status === "error") return tr("errorSub");
    if (status === "waiting") return tr("waitingTitle");
    return `${tr("lastCheck")}: ${formatClock(state?.lastCheckAt ?? null, lang)}`;
  })();

  async function openLog(item: HistoryItem | QueueItem) {
    setLogItem(item);
    setCopied(false);
    if (native) setLogText(await loadNativeLog(item.packageId));
    else setLogText(engineRef.current?.getLog(item.packageId) ?? logFor(item.packageId));
  }

  async function act(type: "defer" | "update_when_closed" | "check_now", packageId?: string) {
    if (native) await sendNativeAction({ type, packageId });
    else engineRef.current?.dispatch({ type, packageId });
  }

  function applyScenario(id: ScenarioId) {
    engineRef.current?.applyScenario(id);
    if (id === "history-log") {
      setView("history");
      const item = engineRef.current?.state.history.find((h) => h.result === "failed");
      if (item) void openLog(item);
    } else if (id === "uptodate") {
      setView("updates");
      setLogItem(null);
    } else if (id === "error") {
      setView("updates");
    } else {
      setView("updates");
      setLogItem(null);
    }
  }

  const history = (state?.history ?? []).filter((h) => (filter === "all" ? true : h.result === filter));

  return (
    <div className={`app-shell ${logItem ? "drawer-open" : ""}`}>
      <header className="titlebar">
        <div className="titlebar-brand">
          <img src={trayIconFor(status)} alt="" width={20} height={20} />
          <span>{config.branding.appName}</span>
          <span className="org-badge">{config.branding.orgBadge}</span>
          <span style={{ color: "var(--muted)", fontWeight: 500 }}>{config.branding.orgName}</span>
        </div>
        <div className="titlebar-actions">
          <button className={`chip-btn ${lang === "nb" ? "active" : ""}`} onClick={() => setLang("nb")}>NO</button>
          <button className={`chip-btn ${lang === "en" ? "active" : ""}`} onClick={() => setLang("en")}>EN</button>
          <button
            className="chip-btn"
            onClick={() => setThemeMode(resolveTheme(themeMode) === "dark" ? "light" : "dark")}
            aria-label={tr("theme")}
          >
            {resolveTheme(themeMode) === "dark" ? (lang === "nb" ? "Lys" : "Light") : lang === "nb" ? "Mørk" : "Dark"}
          </button>
          {!native && (
            <div className="win-controls" aria-hidden>
              <span>—</span>
              <span>□</span>
              <span>×</span>
            </div>
          )}
        </div>
      </header>

      <div className="workspace">
        <nav className="sidebar">
          <button className={`nav-btn ${view === "updates" ? "active" : ""}`} onClick={() => setView("updates")}>
            <img src={trayIconFor(status)} alt="" />
            {tr("navUpdates")}
          </button>
          <button className={`nav-btn ${view === "history" ? "active" : ""}`} onClick={() => setView("history")}>
            <img src="/tela/emblem-downloads.svg" alt="" />
            {tr("navHistory")}
          </button>
          <button className={`nav-btn ${view === "settings" ? "active" : ""}`} onClick={() => setView("settings")}>
            <img src="/tela/emblem-warning.svg" alt="" />
            {tr("navSettings")}
          </button>
          <div className="sidebar-foot">
            <div>{tr("managed")}</div>
            <div>{state?.machine ?? "—"}</div>
          </div>
        </nav>

        <main className="main">
          {view === "updates" && state && (
            <>
              <section className="hero">
                <img className="hero-icon" src={heroIconFor(status)} alt="" />
                <div>
                  <h1>{heroTitle}</h1>
                  <p>{heroSub}</p>
                </div>
                <div className="hero-meta">
                  <div>{tr("lastSync")}</div>
                  <div>{formatClock(state.lastSuccessAt, lang)}</div>
                  <button className="btn" style={{ marginTop: 8 }} onClick={() => void act("check_now")}>
                    {tr("checkNow")}
                  </button>
                </div>
              </section>

              {state.queue.length > 0 && (
                <section className="section">
                  <h2>{tr("queueTitle")}</h2>
                  <div className="card">
                    {state.queue.map((item) => (
                      <QueueRow key={item.packageId} item={item} lang={lang} onLog={() => void openLog(item)} />
                    ))}
                  </div>
                </section>
              )}

              {state.waiting.length > 0 && (
                <section className="section">
                  <h2>{tr("waitingTitle")}</h2>
                  <div className="card">
                    {state.waiting.map((item) => (
                      <WaitingCard
                        key={item.packageId}
                        item={item}
                        lang={lang}
                        tr={tr}
                        onDefer={() => void act("defer", item.packageId)}
                        onWhenClosed={() => void act("update_when_closed", item.packageId)}
                      />
                    ))}
                  </div>
                </section>
              )}

              {status === "up_to_date" && (
                <section className="section card policy-mini">
                  <h2>{tr("policyOverview")}</h2>
                  <PolicyGrid config={config} state={state} lang={lang} tr={tr} />
                </section>
              )}

              {state.history.length > 0 && status !== "up_to_date" && (
                <section className="section">
                  <h2>{tr("historyTitle")}</h2>
                  <div className="card">
                    {state.history.slice(0, 3).map((item) => (
                      <button
                        key={item.id}
                        className="history-row"
                        onClick={() => void openLog(item)}
                      >
                        <AppMark id={item.packageId} name={item.name} />
                        <div>
                          <div className="app-name">{item.name}</div>
                          <div className="app-ver">
                            {tr("versionArrow", { from: item.fromVersion, to: item.toVersion })} · {formatClock(item.finishedAt, lang)}
                          </div>
                        </div>
                        <span className={`pill ${item.result === "updated" ? "ok" : item.result === "failed" ? "err" : ""}`}>
                          {item.result === "updated" ? tr("resultUpdated") : item.result === "failed" ? tr("resultFailed") : item.result}
                        </span>
                        <span className="btn">{tr("viewLog")}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {view === "history" && state && (
            <section>
              <h1 style={{ marginTop: 0, fontSize: 24 }}>{tr("historyTitle")}</h1>
              <div className="tabs">
                {(["all", "updated", "failed"] as HistoryFilter[]).map((id) => (
                  <button key={id} className={`tab ${filter === id ? "active" : ""}`} onClick={() => setFilter(id)}>
                    {id === "all" ? tr("filterAll") : id === "updated" ? tr("filterUpdated") : tr("filterFailed")}
                  </button>
                ))}
              </div>
              <div className="card">
                {history.length === 0 && <div className="history-row">{tr("historyEmpty")}</div>}
                {history.map((item) => (
                  <button key={item.id} className="history-row" onClick={() => void openLog(item)}>
                    <AppMark id={item.packageId} name={item.name} />
                    <div>
                      <div className="app-name">{item.name}</div>
                      <div className="app-ver">
                        {tr("versionArrow", { from: item.fromVersion, to: item.toVersion })} · {formatClock(item.finishedAt, lang)}
                      </div>
                    </div>
                    <span className={`pill ${item.result === "updated" ? "ok" : item.result === "failed" ? "err" : ""}`}>
                      {item.result === "updated" ? tr("resultUpdated") : item.result === "failed" ? tr("resultFailed") : item.result}
                    </span>
                    <span className="btn">{tr("viewLog")}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {view === "settings" && state && (
            <section>
              <h1 style={{ marginTop: 0, fontSize: 24 }}>{tr("settingsTitle")}</h1>
              <div className="banner">
                <img src="/tela/emblem-warning.svg" alt="" width={22} height={22} />
                <div>
                  <strong>{tr("readOnly")}</strong>
                  <div style={{ color: "var(--muted)" }}>{tr("settingsLead")}</div>
                </div>
              </div>
              <PolicyGrid config={config} state={state} lang={lang} tr={tr} />
              <p style={{ color: "var(--muted)" }}>{tr("neverKill")}</p>
            </section>
          )}
        </main>
      </div>

      {!native && (
        <div className="demo-bar" role="toolbar" aria-label={tr("demoBar")}>
          <span className="label">{tr("demoBar")}</span>
          <button className="btn primary" onClick={() => { engineRef.current?.runUpdate(); setView("updates"); setLogItem(null); }}>{tr("demoRun")}</button>
          <button className="btn" onClick={() => applyScenario("waiting")}>{tr("demoWaiting")}</button>
          <button className="btn" onClick={() => applyScenario("error")}>{tr("demoError")}</button>
          <button className="btn" onClick={() => applyScenario("uptodate")}>{tr("demoClean")}</button>
        </div>
      )}

      {logItem && (
        <>
          <div className="drawer-backdrop" onClick={() => setLogItem(null)} />
          <aside className="drawer" role="dialog" aria-label={tr("logTitle")}>
            <header>
              <div>
                <strong>{tr("logTitle")}</strong>
                <div style={{ color: "var(--muted)", fontSize: 12 }}>
                  {logItem.name} · {tr("exitCode")} {"exitCode" in logItem ? logItem.exitCode : 0}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  className="btn"
                  onClick={async () => {
                    await navigator.clipboard.writeText(logText);
                    setCopied(true);
                  }}
                >
                  {copied ? tr("copied") : tr("copyLog")}
                </button>
                <button className="btn" onClick={() => setLogItem(null)}>{tr("close")}</button>
              </div>
            </header>
            <pre>{logText}</pre>
          </aside>
        </>
      )}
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

function phaseLabel(item: QueueItem, lang: Language): string {
  const map: Record<string, MessageKey> = {
    queued: "phaseQueued",
    downloading: "phaseDownloading",
    installing: "phaseInstalling",
    completed: "phaseCompleted",
    failed: "phaseFailed",
    waiting_for_close: "phaseWaiting",
  };
  return t(lang, map[item.status] ?? "phaseQueued");
}

function QueueRow({ item, lang, onLog }: { item: QueueItem; lang: Language; onLog: () => void }) {
  const speed = formatBytesPerSecond(item.bytesPerSecond);
  const pillClass = item.status === "failed" ? "err" : item.status === "completed" ? "ok" : "info";
  return (
    <div className="queue-row">
      <AppMark id={item.packageId} name={item.name} />
      <div>
        <div className="app-name">{item.name}</div>
        <div className="app-ver">
          {t(lang, "versionArrow", { from: item.currentVersion, to: item.availableVersion })}
          {speed ? ` · ${t(lang, "speed", { speed })}` : ""}
        </div>
        <div className="progress" aria-valuenow={item.progress} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${item.progress}%` }} />
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
        <span className={`pill ${pillClass}`}>{phaseLabel(item, lang)}</span>
        {item.logFile && (
          <button className="btn" onClick={onLog}>{t(lang, "viewLog")}</button>
        )}
      </div>
    </div>
  );
}

function WaitingCard({
  item,
  lang,
  tr,
  onDefer,
  onWhenClosed,
}: {
  item: WaitingItem;
  lang: Language;
  tr: (key: MessageKey, vars?: Record<string, string | number>) => string;
  onDefer: () => void;
  onWhenClosed: () => void;
}) {
  return (
    <div className="wait-card">
      <img src="/tela/emblem-warning.svg" alt="" width={32} height={32} />
      <div>
        <div className="app-name">{item.name}</div>
        <div className="app-ver">
          {tr("waitingBody", { name: item.name, from: item.currentVersion, to: item.availableVersion })}
        </div>
        {item.deferUntil && (
          <div className="app-ver">{tr("deferredUntil", { time: formatClock(item.deferUntil, lang) })}</div>
        )}
        <div className="wait-actions">
          <button className="btn primary" onClick={onWhenClosed}>{tr("updateWhenClosed")}</button>
          <button className="btn" onClick={onDefer}>{tr("deferHour")}</button>
        </div>
      </div>
    </div>
  );
}

function PolicyGrid({
  config,
  state,
  lang,
  tr,
}: {
  config: AppConfig;
  state: UpdateState;
  lang: Language;
  tr: (key: MessageKey, vars?: Record<string, string | number>) => string;
}) {
  const list = config.policy.mode === "allowlist" ? config.policy.allowlist : config.policy.blocklist;
  return (
    <div className="settings-grid">
      <div className="card setting">
        <div className="label">{tr("schedule")}</div>
        <div className="value">{tr("everyHours", { n: config.schedule.intervalHours })}</div>
      </div>
      <div className="card setting">
        <div className="label">{tr("policyMode")}</div>
        <div className="value">{config.policy.mode === "allowlist" ? tr("modeAllowlist") : tr("modeBlocklist")}</div>
      </div>
      <div className="card setting">
        <div className="label">{config.policy.mode === "allowlist" ? tr("allowlist") : tr("blocklist")}</div>
        <div className="value">{list.length ? list.join(", ") : tr("none")}</div>
      </div>
      <div className="card setting">
        <div className="label">{tr("autoUpdate")}</div>
        <div className="value">{config.policy.autoUpdate ? tr("on") : tr("off")}</div>
      </div>
      <div className="card setting">
        <div className="label">{tr("deferral")}</div>
        <div className="value">{tr("deferralValue", { n: config.policy.deferralMinutes, m: config.policy.maxDeferralCount })}</div>
      </div>
      <div className="card setting">
        <div className="label">{tr("lastSync")}</div>
        <div className="value">{formatClock(state.lastCheckAt, lang)}</div>
      </div>
      <div className="card setting">
        <div className="label">{tr("managedBy")}</div>
        <div className="value">{config.managedBy ?? tr("managed")}</div>
      </div>
      <div className="card setting">
        <div className="label">{tr("winget")}</div>
        <div className="value" style={{ fontSize: 12, fontWeight: 500, wordBreak: "break-all" }}>{state.wingetPath ?? "—"}</div>
      </div>
    </div>
  );
}
