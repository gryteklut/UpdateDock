export const copy = {
  checking: "Checking",
  updatingN: "Updating apps",
  updatingOne: "Updating apps",
  upToDate: "Up to date",
  waitingOne: "Waiting for an app",
  waitingN: "Waiting for apps",
  failedOne: "Retrying later",
  failedN: "Retrying later",
  chromeOpen: "{name} is open",
  updateWhenClosed: "Update when closed",
  deferHour: "Try later",
  deferredUntil: "We'll try again after {time}",
  updatedToday: "{n} today",
  updatedTodayOne: "1 today",
  recentUpdates: "Recent",
  historyEmpty: "No recent updates",
  copyLog: "Copy log for IT",
  copied: "Copied",
  copyDetails: "Copy details for IT",
  back: "Back",
  policy: "Policy",
  careLine: "Updates run automatically · Managed by IT",
  retryLater: "Retrying later",
  retryNote: "We'll try updating {name} again automatically.",
  updatedNote: "{name} is up to date.",
  technicalLog: "Technical log",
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
  installing: "Installing",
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
