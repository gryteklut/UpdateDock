import { useEffect, useMemo, useRef, useState } from "react";
import {
  hideNativeFlyout,
  listenNativeState,
  loadNativeConfig,
  loadNativeLog,
  loadNativeState,
  resizeNativeFlyout,
  sendNativeAction,
} from "./bridge";
import { defaultConfig } from "./config";
import { t } from "./i18n";
import { logFor } from "./logs";
import { isTauriRuntime, MockWingetEngine } from "./mock/engine";
import {
  compactVersion,
  formatBytesPerSecond,
  formatClock,
  heroIconFor,
  shortName,
  statusPhrase,
  trayIconFor,
  updatedTodayCount,
  visibleWaiting,
} from "./status";
import type {
  AppConfig,
  HistoryItem,
  QueueItem,
  ScenarioId,
  ThemeMode,
  UpdateState,
  WaitingItem,
} from "./types";

function readQuery(): {
  scenario: ScenarioId | null;
  theme: ThemeMode | null;
  log: string | null;
  freeze: boolean;
  flyout: boolean | null;
  expand: boolean;
  policy: boolean;
  excluded: boolean;
} {
  const q = new URLSearchParams(window.location.search);
  const flyoutRaw = q.get("flyout");
  return {
    scenario: q.get("scenario") as ScenarioId | null,
    theme: q.get("theme") as ThemeMode | null,
    log: q.get("log"),
    freeze: q.get("freeze") === "1",
    flyout: flyoutRaw == null ? null : flyoutRaw !== "0",
    expand: q.get("expand") === "1" || q.get("scenario") === "history-log",
    policy: q.get("policy") === "1",
    excluded: q.get("excluded") === "1",
  };
}

function resolveTheme(mode: ThemeMode): "dark" | "light" {
  if (mode === "dark" || mode === "light") return mode;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function taskbarClock(): string {
  return new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function RefreshIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M13.2 8A5.2 5.2 0 1 1 11.4 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path d="M11.2 2.4v2.8H14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function logTitle(name: string): string {
  return shortName(name).split(/\s+/)[0] ?? shortName(name);
}

export default function App() {
  const query = useMemo(() => readQuery(), []);
  const native = isTauriRuntime();
  const engineRef = useRef<MockWingetEngine | null>(null);
  const flyoutRef = useRef<HTMLElement | null>(null);

  const [config, setConfig] = useState<AppConfig>(defaultConfig);
  const [state, setState] = useState<UpdateState | null>(null);
  const [themeMode, setThemeMode] = useState<ThemeMode>(query.theme ?? (isTauriRuntime() ? "system" : "dark"));
  const [logItem, setLogItem] = useState<HistoryItem | QueueItem | null>(null);
  const [logText, setLogText] = useState("");
  const [copied, setCopied] = useState(false);
  const [flyoutOpen, setFlyoutOpen] = useState(query.flyout ?? true);
  const [historyOpen, setHistoryOpen] = useState(query.expand);
  const [policyOpen, setPolicyOpen] = useState(query.policy);
  const [excludedOpen, setExcludedOpen] = useState(query.excluded);
  const [clock, setClock] = useState(taskbarClock);

  useEffect(() => {
    document.documentElement.style.setProperty("--accent", config.branding.accentColor);
    document.documentElement.lang = "en";
    document.title = config.branding.appName;
    document.documentElement.classList.toggle("native-flyout", native);
  }, [config, native]);

  useEffect(() => {
    const apply = () => {
      document.documentElement.classList.toggle("dark", resolveTheme(themeMode) === "dark");
    };
    apply();
    if (themeMode !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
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
          setHistoryOpen(true);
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

  useEffect(() => {
    if (!native || !flyoutRef.current) return;
    const node = flyoutRef.current;
    const sync = () => {
      const height = Math.ceil(node.getBoundingClientRect().height);
      void resizeNativeFlyout(height);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    return () => observer.disconnect();
  }, [native, state, logItem, historyOpen, policyOpen]);

  const shownWaiting = visibleWaiting(state?.waiting ?? []);
  const status = state
    ? (state.overallStatus === "waiting" && shownWaiting.length === 0
        ? (state.queue.length > 0 ? "updating" : "up_to_date")
        : state.overallStatus)
    : "checking";
  const phrase = statusPhrase(state ? { ...state, overallStatus: status, waiting: shownWaiting } : null);
  const todayCount = updatedTodayCount(state);
  const footerLabel =
    todayCount === 1 ? t("updatedTodayOne") : todayCount > 0 ? t("updatedToday", { n: todayCount }) : t("recentUpdates");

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
    setPolicyOpen(false);
    if (id === "history-log") {
      setHistoryOpen(true);
      const item = engineRef.current?.state.history.find((h) => h.result === "failed");
      if (item) void openLog(item);
    } else {
      setHistoryOpen(false);
      setLogItem(null);
    }
  }

  const appliedTheme = resolveTheme(themeMode);
  const recent = (state?.history ?? []).slice(0, 5);

  const calm = !logItem && !historyOpen && !policyOpen && (state?.queue.length ?? 0) === 0 && shownWaiting.length === 0;

  const flyout = (
    <section className={`flyout${calm ? " calm" : ""}`} ref={flyoutRef} role="dialog" aria-label={config.branding.appName}>
      {logItem ? (
        <div className="log-pane">
          <header className="flyout-header">
            <button className="text-btn back-btn" onClick={() => setLogItem(null)}>
              ← {logTitle(logItem.name)}
            </button>
            <button
              className="text-btn copy-btn"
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
            <img src={heroIconFor(status)} alt="" width={18} height={18} />
            <div className="header-phrase">{phrase}</div>
            <button className="icon-btn" onClick={() => void act("check_now")} aria-label={t("checkNow")} title={t("checkNow")}>
              <RefreshIcon />
            </button>
          </header>

          {state && (state.queue.length > 0 || shownWaiting.length > 0) && (
            <div className="flyout-body">
              {state.queue.map((item) => (
                <QueueRow key={item.packageId} item={item} onOpen={() => void openLog(item)} />
              ))}
              {shownWaiting.map((item) => (
                <WaitingRow
                  key={item.packageId}
                  item={item}
                  onDefer={() => void act("defer", item.packageId)}
                  onWhenClosed={() => void act("update_when_closed", item.packageId)}
                />
              ))}
            </div>
          )}

          {historyOpen && (
            <div className="flyout-body history-pane">
              {recent.length === 0 && <p className="muted">{t("historyEmpty")}</p>}
              {recent.map((item) => (
                <button key={item.id} className="history-row" onClick={() => void openLog(item)}>
                  <span className={item.result === "failed" ? "fail-name" : "app-name"}>{shortName(item.name)}</span>
                  <span className="muted">{compactVersion(item.toVersion)}</span>
                </button>
              ))}
            </div>
          )}

          {policyOpen && state && (
            <PolicyPane
              config={config}
              state={state}
              excludedOpen={excludedOpen}
              onToggleExcluded={() => setExcludedOpen((open) => !open)}
            />
          )}

          <footer className="flyout-footer">
            <button className="footer-link" onClick={() => setHistoryOpen((open) => !open)}>
              {footerLabel}
            </button>
            <button className="footer-link" onClick={() => setPolicyOpen((open) => !open)}>
              {t("policy")}
            </button>
          </footer>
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
        <button className="chip" onClick={() => { engineRef.current?.runUpdate(); setHistoryOpen(false); setLogItem(null); setFlyoutOpen(true); }}>{t("demoRun")}</button>
        <button className="chip" onClick={() => applyScenario("waiting")}>{t("demoWaiting")}</button>
        <button className="chip" onClick={() => applyScenario("error")}>{t("demoError")}</button>
        <button className="chip" onClick={() => applyScenario("history-log")}>{t("demoHistory")}</button>
        <button className="chip" onClick={() => applyScenario("uptodate")}>{t("demoClean")}</button>
        <button
          className="chip"
          onClick={() => setThemeMode(appliedTheme === "dark" ? "light" : "dark")}
        >
          {appliedTheme === "dark" ? t("themeLight") : t("themeDark")}
        </button>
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

function PolicyPane({
  config,
  state,
  excludedOpen,
  onToggleExcluded,
}: {
  config: AppConfig;
  state: UpdateState;
  excludedOpen: boolean;
  onToggleExcluded: () => void;
}) {
  const engine = config.engine ?? state.engine ?? "standalone";
  if (engine === "wau") {
    const excluded = config.wau?.excluded ?? (Array.isArray(state.policySnapshot?.excluded) ? (state.policySnapshot?.excluded as string[]) : []);
    const excludedLabel =
      excluded.length === 0 ? t("excludedNone") : excluded.length === 1 ? t("excludedOne") : t("excludedN", { n: excluded.length });
    return (
      <div className="policy-pane">
        <div className="policy-row"><span>{t("engine")}</span><span className="policy-value">{t("engineWau")}</span></div>
        <div className="policy-row"><span>{t("scheduleLabel")}</span><span className="policy-value">{config.wau?.scheduleLabel ?? "Daily · At logon"}</span></div>
        <div className="policy-row"><span>{t("toasts")}</span><span className="policy-value">{config.wau?.toastsSilenced === false ? t("toastsOn") : t("toastsSilenced")}</span></div>
        <div className="policy-row">
          <span>{t("excluded")}</span>
          <button className="policy-excluded" onClick={onToggleExcluded}>{excludedLabel}</button>
        </div>
        {excludedOpen && excluded.length > 0 && (
          <ul className="policy-ids">
            {excluded.map((id) => (
              <li key={id}>{id}</li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="policy-pane">
      <div>{t("schedule", { n: config.schedule.intervalHours })}</div>
      <div>{config.policy.mode === "allowlist" ? t("modeAllowlist") : t("modeBlocklist")}</div>
      <div>{config.policy.autoUpdate ? t("autoOn") : t("autoOff")}</div>
      <div>{t("managedBy", { name: config.managedBy ?? "IT" })}</div>
    </div>
  );
}

function QueueRow({ item, onOpen }: { item: QueueItem; onOpen: () => void }) {
  const queued = item.status === "queued";
  const speed = formatBytesPerSecond(item.bytesPerSecond);
  const version = compactVersion(item.availableVersion);
  const meta =
    item.status === "failed"
      ? "Failed"
      : queued
        ? version
        : speed
          ? `${version}  ${t("speed", { speed })}`
          : `${version}  ${t("percent", { n: Math.round(item.progress) })}`;
  return (
    <button className={`queue-row${queued ? " queued" : ""}`} onClick={onOpen}>
      <div className="row-line">
        <span className="app-name">{shortName(item.name)}</span>
        <span className="row-meta">{meta}</span>
      </div>
      {!queued && item.status !== "failed" && (
        <div className="progress" aria-valuenow={item.progress} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${Math.max(item.progress, 2)}%` }} />
        </div>
      )}
    </button>
  );
}

function WaitingRow({
  item,
  onDefer,
  onWhenClosed,
}: {
  item: WaitingItem;
  onDefer: () => void;
  onWhenClosed: () => void;
}) {
  return (
    <div className="wait-row">
      <div className="row-line">
        <img src="/tela/emblem-warning.svg" alt="" width={14} height={14} />
        <span className="app-name">{t("chromeOpen", { name: shortName(item.name) })}</span>
      </div>
      {item.deferUntil && <div className="muted defer-note">{t("deferredUntil", { time: formatClock(item.deferUntil) })}</div>}
      <div className="wait-actions">
        <button className="text-btn" onClick={onWhenClosed}>{t("updateWhenClosed")}</button>
        <span className="dot">·</span>
        <button className="text-btn" onClick={onDefer}>{t("deferHour")}</button>
      </div>
    </div>
  );
}
