import type { AppConfig } from "./types";

export const defaultConfig: AppConfig = {
  schemaVersion: 1,
  branding: {
    appName: "UpdateDock",
    orgName: "Contoso IT",
    orgBadge: "Administrert",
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
    killRunningApps: false,
  },
  ui: { language: "nb", theme: "system" },
  managedBy: "Microsoft Intune",
};
