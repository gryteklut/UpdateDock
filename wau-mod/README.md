# UpdateDock WAU GUI mod

Drop-in tray UI for an existing [Winget-AutoUpdate](https://github.com/Romanitho/Winget-AutoUpdate) deployment. UpdateDock auto-detects WAU and uses it as the engine. If WAU is absent, the standalone `worker/` path still works.

## 2-minute Intune add-on

1. Deploy WAU first (MSI + your ADMX / `excluded_apps.txt` / `WAU_ListPath`).
2. Package this folder as a Win32 app.
3. Install command:

```text
powershell.exe -ExecutionPolicy Bypass -File Install-UpdateDockWauMod.ps1
```

4. Detection: `Detect-UpdateDockWauMod.ps1`

The installer copies the tray app, writes `C:\ProgramData\UpdateDock\config.json` only when that file is missing, and copies the deferral mods into the WAU `mods` folder.

## What stays untouched

- `excluded_apps.txt` / `included_apps.txt`
- `WAU_ListPath` and other ADMX policies
- WAU scheduled tasks

By default the installer sets only `WAU_NotificationLevel = None` so stock WAU toasts stop. Pass `-KeepWauToasts` to leave notification policy alone.

## Layered config

1. `HKLM:\SOFTWARE\Policies\Romanitho\Winget-AutoUpdate` overrides local WAU values.
2. Optional `WAU_ListPath` (URL, UNC, or local) remains WAU's list source. UpdateDock reads the resulting local list files and never rewrites them.
3. Local `config.json` is upgrade-safe: later installs do not replace an existing file. `centralConfigUrl` is applied only when the local file is first created.

## Open-app deferral

Open apps are deferred silently by default. `mods/_UpdateDock-DeferHelper.ps1` skips the upgrade while the mapped process is running or a deferral is still active. The helper never kills a process. Exit `1` tells WAU to skip that upgrade for now.
