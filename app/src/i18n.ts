export const copy = {
  checking: "Checking for updates",
  updatingN: "Updating {n} apps",
  updatingOne: "Updating 1 app",
  upToDate: "All up to date",
  waitingOne: "1 update waiting",
  waitingN: "{n} updates waiting",
  failedOne: "1 update failed",
  failedN: "{n} updates failed",
  chromeOpen: "{name} is open",
  updateWhenClosed: "Update on close",
  deferHour: "Defer 1h",
  deferredUntil: "Deferred until {time}",
  updatedToday: "{n} updated today",
  updatedTodayOne: "1 updated today",
  recentUpdates: "Recent updates",
  historyEmpty: "No recent updates",
  copyLog: "Copy",
  copied: "Copied",
  back: "Back",
  policy: "Policy",
  schedule: "Every {n} hours, plus startup",
  modeBlocklist: "Blocklist",
  modeAllowlist: "Allowlist",
  autoOn: "Automatic updates on",
  autoOff: "Automatic updates off",
  managedBy: "Managed by {name}",
  engine: "Engine",
  engineWau: "WAU",
  engineStandalone: "Standalone",
  scheduleLabel: "Schedule",
  toasts: "Toasts",
  toastsSilenced: "Silenced",
  toastsOn: "On",
  excluded: "Excluded",
  excludedOne: "1 app",
  excludedN: "{n} apps",
  excludedNone: "None",
  demoBar: "Preview",
  demoRun: "Run update",
  demoWaiting: "App open",
  demoError: "Error with log",
  demoClean: "All up to date",
  demoHistory: "History log",
  themeLight: "Light",
  themeDark: "Dark",
  checkNow: "Check now",
  speed: "{speed}/s",
  percent: "{n}%",
} as const;

export type MessageKey = keyof typeof copy;

export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  let text: string = copy[key];
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}
