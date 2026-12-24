import type { AppConfig } from "./types";

export const defaultConfig: AppConfig = {
  schemaVersion: 1,
  engine: "wau",
  silenceWauToasts: true,
  branding: {
    appName: "UpdateDock",
    orgName: "Contoso IT",
    orgBadge: "Managed",
    accentColor: "#0F6CBD",
  },
  schedule: {
    intervalHours: 4,
    runAtStartup: true,
    quietHours: { enabled: false, start: "22:00", end: "06:00" },
  },
  policy: {
    mode: "blocklist",
    allowlist: [],
    blocklist: ["Microsoft.WindowsStore", "Microsoft.DesktopAppInstaller"],
    autoUpdate: true,
    deferralMinutes: 60,
    maxDeferralCount: 3,
    hiddenDeferral: true,
    killRunningApps: false,
  },
  ui: { theme: "system" },
  managedBy: "Microsoft Intune",
  wau: {
    scheduleLabel: "Daily · At logon",
    notificationLevel: "None",
    toastsSilenced: true,
    excluded: ["Microsoft.Teams", "Google.Chrome", "Docker.DockerDesktop"],
    included: [],
    listPath: null,
    updatesInterval: "Daily",
    updatesAtLogon: true,
  },
};
