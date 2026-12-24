import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  hideNativeFlyout,
  listenNativeFlyout,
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
import { prefersReducedMotion, useDrawer } from "./motion";
import {
  compactVersion,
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

function statusSafe(state: UpdateState | null): string {
  return state?.overallStatus ?? "checking";
}

function CheckDraw() {
  return (
    <svg className="check-draw" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3.2 8.2 6.4 11.3 12.8 4.6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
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
  const [flyoutOpen, setFlyoutOpen] = useState(native ? false : (query.flyout ?? true));
  const closeTimerRef = useRef<number | null>(null);
  const [historyOpen, setHistoryOpen] = useState(query.expand || query.policy || query.excluded);
  const [policyOpen, setPolicyOpen] = useState(query.policy || query.excluded);
  const [excludedOpen, setExcludedOpen] = useState(query.excluded);
  const historyDrawer = useDrawer(historyOpen, query.freeze);
  const policyDrawer = useDrawer(policyOpen, query.freeze);
  const excludedDrawer = useDrawer(excludedOpen, query.freeze);
  const [clock, setClock] = useState(taskbarClock);
  const [refreshSpin, setRefreshSpin] = useState(false);
  const [aura, setAura] = useState<"idle" | "updating" | "success" | "error">("idle");
  const historyLenRef = useRef(0);
  const statusRef = useRef(statusSafe(null));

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
      if (excludedOpen) {
        setExcludedOpen(false);
        return;
      }
      if (policyOpen) {
        setPolicyOpen(false);
        return;
      }
      if (historyOpen) {
        setHistoryOpen(false);
        return;
      }
      closeFlyout();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [logItem, excludedOpen, policyOpen, historyOpen, native]);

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
  }, [native, state, logItem, historyOpen, policyOpen, excludedOpen]);

  useEffect(() => {
    if (!flyoutOpen || !flyoutRef.current) return;
    flyoutRef.current.focus({ preventScroll: true });
  }, [flyoutOpen]);

  useEffect(() => {
    if (!native) return;
    let stop = () => undefined as void;
    void listenNativeFlyout(
      () => openFlyout(),
      () => closeFlyout(),
    ).then((unsub) => {
      stop = unsub;
    });
    return () => stop();
  }, [native]);

  const shownWaiting = visibleWaiting(state?.waiting ?? []);
  const status = state
    ? (state.overallStatus === "waiting" && shownWaiting.length === 0
        ? (state.queue.length > 0 ? "updating" : "up_to_date")
        : state.overallStatus)
    : "checking";
  const phrase = statusPhrase(state ? { ...state, overallStatus: status, waiting: shownWaiting } : null);
  const todayCount = updatedTodayCount(state);
  const todayLabel =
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

  function closeDisclosure() {
    setHistoryOpen(false);
    setPolicyOpen(false);
    setExcludedOpen(false);
  }

  function applyScenario(id: ScenarioId) {
    engineRef.current?.applyScenario(id);
    openFlyout();
    closeDisclosure();
    if (id === "history-log") {
      setHistoryOpen(true);
      const item = engineRef.current?.state.history.find((h) => h.result === "failed");
      if (item) void openLog(item);
    } else {
      setLogItem(null);
    }
  }

  const appliedTheme = resolveTheme(themeMode);
  const recent = (state?.history ?? []).slice(0, 5);
  const idleRest =
    !logItem &&
    (state?.queue.length ?? 0) === 0 &&
    shownWaiting.length === 0 &&
    (status === "up_to_date" || status === "checking");
  const calm = idleRest && !historyDrawer.present && !policyDrawer.present;

  useEffect(() => {
    const nextAura = status === "updating" || status === "checking" ? "updating" : status === "error" ? "error" : "idle";
    const historyLen = state?.history.length ?? 0;
    const finishedOne = historyLen > historyLenRef.current && historyLenRef.current > 0;
    const finishedAll = statusRef.current === "updating" && status === "up_to_date";
    historyLenRef.current = historyLen;
    statusRef.current = status;
    if ((finishedOne || finishedAll) && !prefersReducedMotion()) {
      setAura("success");
      const id = window.setTimeout(() => setAura(nextAura), 900);
      return () => window.clearTimeout(id);
    }
    setAura(nextAura);
  }, [state?.history.length, status]);

  function openFlyout() {
    if (closeTimerRef.current != null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setFlyoutOpen(true);
  }

  function closeFlyout() {
    if (closeTimerRef.current != null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setFlyoutOpen(false);
    if (!native) return;
    if (prefersReducedMotion() || query.freeze) {
      void hideNativeFlyout();
      return;
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      void hideNativeFlyout();
    }, 460);
  }

  function trackSpecular(event: ReactPointerEvent<HTMLElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty("--my", `${event.clientY - rect.top}px`);
  }

  function toggleHistory() {
    setHistoryOpen((open) => {
      if (open) {
        setPolicyOpen(false);
        setExcludedOpen(false);
      }
      return !open;
    });
  }

  const todayButton = (
    <button
      className="today-btn"
      aria-expanded={historyOpen}
      aria-controls="history-drawer"
      onClick={toggleHistory}
    >
      {todayLabel}
    </button>
  );

  const flyout = (
    <section
      className={`flyout${calm ? " calm" : ""}${idleRest ? " idle" : ""}${query.freeze ? " still" : ""}`}
      ref={flyoutRef}
      role="dialog"
      aria-modal="false"
      aria-label={config.branding.appName}
      id="updatedock-flyout"
      aria-hidden={!flyoutOpen}
      hidden={!flyoutOpen}
      tabIndex={-1}
      data-aura={aura}
      onPointerMove={trackSpecular}
    >
      <div className="flyout-aura" aria-hidden="true" />
      <div className="flyout-specular" aria-hidden="true" />
      <div className="flyout-inner">
      {logItem ? (
        <div className={`log-pane pane-swap${query.freeze ? " still" : ""}`}>
          <header className="flyout-header">
            <button className="text-btn back-btn" onClick={() => setLogItem(null)}>
              ← {shortName(logItem.name)}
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
        <div className={`pane-swap${query.freeze ? " still" : ""}`}>
          <header className="flyout-header">
            <img src={heroIconFor(status)} alt="" width={16} height={16} />
            <div
              className="header-phrase"
              aria-live={status === "error" ? undefined : "polite"}
              role={status === "error" ? "alert" : undefined}
            >
              {phrase}
            </div>
            {idleRest && todayButton}
            <button
              className={`icon-btn${idleRest ? " hover-reveal" : ""}${refreshSpin ? " spinning" : ""}`}
              onClick={() => {
                setRefreshSpin(true);
                void act("check_now");
              }}
              onAnimationEnd={() => setRefreshSpin(false)}
              aria-label={t("checkNow")}
              title={t("checkNow")}
            >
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

          <div
            id="history-drawer"
            className={`drawer history-pane${historyDrawer.expanded ? " open" : ""}${query.freeze ? " still" : ""}`}
            hidden={historyDrawer.hidden}
            onTransitionEnd={historyDrawer.onTransitionEnd}
          >
            {recent.length === 0 && <p className="muted empty-note">{t("historyEmpty")}</p>}
            {recent.map((item) => (
              <button key={item.id} className="history-row" onClick={() => void openLog(item)}>
                <span className={item.result === "failed" ? "fail-name" : "app-name"}>{shortName(item.name)}</span>
                <span className="muted">{compactVersion(item.toVersion)}</span>
              </button>
            ))}

            {state && (
              <>
                <button
                  className="policy-toggle"
                  aria-expanded={policyOpen}
                  aria-controls="policy-drawer"
                  onClick={() => setPolicyOpen((open) => !open)}
                >
                  {t("policy")}
                </button>
                <div
                  id="policy-drawer"
                  className={`drawer${policyDrawer.expanded ? " open" : ""}${query.freeze ? " still" : ""}`}
                  hidden={policyDrawer.hidden}
                  onTransitionEnd={policyDrawer.onTransitionEnd}
                >
                  <PolicyPane
                    config={config}
                    state={state}
                    excludedOpen={excludedOpen}
                    excludedPresent={excludedDrawer.present}
                    excludedExpanded={excludedDrawer.expanded}
                    excludedHidden={excludedDrawer.hidden}
                    freeze={query.freeze}
                    onExcludedTransitionEnd={excludedDrawer.onTransitionEnd}
                    onToggleExcluded={() => setExcludedOpen((open) => !open)}
                  />
                </div>
              </>
            )}
          </div>

          {!idleRest && <div className="today-slot">{todayButton}</div>}
        </div>
      )}
      </div>
    </section>
  );

  if (native) {
    return <div className="native-shell">{flyout}</div>;
  }

  return (
    <div className="preview-desktop">
      <div className="preview-wallpaper" />
      {flyout}

      <div className="demo-bar" role="toolbar" aria-label={t("demoBar")}>
        <span className="label">{t("demoBar")}</span>
        <button className="chip" onClick={() => { engineRef.current?.runUpdate(); closeDisclosure(); setLogItem(null); openFlyout(); }}>{t("demoRun")}</button>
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
            onClick={() => (flyoutOpen ? closeFlyout() : openFlyout())}
            aria-label={config.branding.appName}
            aria-expanded={flyoutOpen}
            aria-controls="updatedock-flyout"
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
  excludedPresent,
  excludedExpanded,
  excludedHidden,
  freeze,
  onExcludedTransitionEnd,
  onToggleExcluded,
}: {
  config: AppConfig;
  state: UpdateState;
  excludedOpen: boolean;
  excludedPresent: boolean;
  excludedExpanded: boolean;
  excludedHidden: boolean;
  freeze: boolean;
  onExcludedTransitionEnd: (event: { target: EventTarget | null; currentTarget: EventTarget | null; propertyName?: string }) => void;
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
          <button
            className="policy-excluded"
            aria-expanded={excludedOpen}
            aria-controls="excluded-drawer"
            onClick={onToggleExcluded}
          >
            {excludedLabel}
          </button>
        </div>
        {excluded.length > 0 && (
          <ul
            id="excluded-drawer"
            className={`drawer policy-ids${excludedExpanded ? " open" : ""}${freeze ? " still" : ""}`}
            hidden={excludedHidden || !excludedPresent}
            onTransitionEnd={onExcludedTransitionEnd}
          >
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
  const completed = item.status === "completed";
  const installing = item.status === "installing";
  const failed = item.status === "failed";
  const version = compactVersion(item.availableVersion);
  const knownPercent = Number.isFinite(item.progress) && item.progress > 0;
  const indeterminate = installing || !knownPercent;
  const percent = Math.round(item.progress);
  return (
    <button
      className={`queue-row${queued ? " queued" : ""}${installing ? " installing" : ""}${completed ? " completed" : ""}${failed ? " failed" : ""}`}
      onClick={onOpen}
    >
      <div className="row-line">
        {completed && <CheckDraw />}
        <span className="app-name">{shortName(item.name)}</span>
        {!queued && <span className="row-version">{version}</span>}
        {failed && <span className="row-meta" role="alert">Failed</span>}
        {!failed && !queued && !completed && !indeterminate && (
          <span className="row-meta">{t("percent", { n: percent })}</span>
        )}
      </div>
      {!queued && !completed && !failed && (
        <div
          className={`progress${indeterminate ? " indeterminate" : ""}`}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={indeterminate ? undefined : percent}
          aria-valuetext={indeterminate ? t("installing") : t("percent", { n: percent })}
          aria-label={shortName(item.name)}
        >
          <span style={indeterminate ? undefined : { width: `${Math.max(percent, 4)}%` }} />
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
        <button className="text-btn" onClick={onDefer}>{t("deferHour")}</button>
      </div>
    </div>
  );
}
