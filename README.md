# UpdateDock

Linux-inspired Software Updater for Windows. A SYSTEM worker keeps Winget packages current in the background (policy-driven, Intune-ready, zero-touch). A compact Windows 11 tray flyout shows status with Tela icons instead of toast spam.

The UI is English-only.

Public demo: [https://gryteklut.github.io/UpdateDock/](https://gryteklut.github.io/UpdateDock/)

## Screenshots

| Up to date | Updating apps | History |
| --- | --- | --- |
| ![Light resting flyout showing Up to date and 2 today](docs/screenshots/up-to-date.png) | ![Dark updating flyout showing Firefox at 62% with a progress bar](docs/screenshots/updating.png) | ![Dark expanded history showing 7-Zip, Notepad++, and Chrome](docs/screenshots/history.png) |

## Architecture

**Track A — Standalone SYSTEM worker + Tauri v2 desktop app**

UpdateDock also runs as a GUI mod on an existing [Winget-AutoUpdate](https://github.com/Romanitho/Winget-AutoUpdate) install. The tray app auto-detects WAU and uses it as the engine; if WAU is absent, the standalone worker remains the engine.

| Layer | Path | Role |
| --- | --- | --- |
| Worker | `worker/` | PowerShell 5.1/7. Finds `winget.exe` in SYSTEM context, applies allowlist/blocklist, upgrades silently, defers apps that are open. |
| WAU mod | `wau-mod/` | Lean install + config for WAU. Copies the tray app, keeps an upgrade-safe local `config.json`, and never rewrites `excluded_apps.txt`. |
| State | `C:\ProgramData\UpdateDock\` | Standalone `state.json` and logs are SYSTEM-writable and Users read-only. User actions go to `signals\user-actions.json`. In WAU mode the flyout reads WAU logs and policy instead. |
| Flyout | `app/` | Tauri v2 + React frosted-glass tray popover (256px wide, ~48px calm height, auto-height when updating). Tray icon follows engine state. The same frontend runs as a Vite web app with a mock WAU engine and a Windows 11 taskbar preview. |
| Intune | `intune/` | Standalone install, uninstall, detection, and packaging scripts. |

The worker never terminates a running process. If Chrome, Firefox, or another mapped app is open, UpdateDock applies a hidden deferral and retries later. The flyout stays quiet.

## Icons

Status and tray icons come from the **Tela** icon theme chosen for this project:

- `emblem-default` — up to date
- `emblem-downloads` / `emblem-synchronizing` — updating
- `emblem-warning` — waiting / advisory
- `emblem-important` / `dialog-error` — error

Tela is licensed under the GNU General Public License v3.0. The full license text is in [`LICENSES/Tela-GPL-3.0.txt`](LICENSES/Tela-GPL-3.0.txt). Upstream: [vinceliuice/Tela-icon-theme](https://github.com/vinceliuice/Tela-icon-theme).

UpdateDock application code is MIT-licensed. See [`LICENSE`](LICENSE).

## Web preview

The flyout also runs in a browser with a realistic mock WAU engine and a Windows 11 taskbar. Click the Tela tray icon to open or close the flyout:

```bash
cd app
npm install
npm run dev
```

Demo pills: **Run update**, **App open**, **Silent failure**, **History log**, **All up to date**.

Query parameters for screenshots and deep links:

- `?scenario=updating&theme=dark&freeze=1`
- `?scenario=error&theme=dark&expand=1&freeze=1`
- `?scenario=uptodate&theme=light`
- `?scenario=uptodate&theme=dark&policy=1&excluded=1`

## Windows desktop

Requirements: Windows 11, WebView2, Node.js 22, Rust stable, Winget (DesktopAppInstaller).

```powershell
cd app
npm install
npm run tauri dev
```

## Worker

```powershell
# SYSTEM scheduled task runs:
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:\Program Files\UpdateDock\worker\UpdateDock.Worker.ps1"
```

Configuration: `worker/config.json` (schema: `worker/config.schema.json`).  
Runtime state: `worker/state.schema.json`.

## WAU GUI mod

Layered config:

1. `HKLM:\SOFTWARE\Policies\Romanitho\Winget-AutoUpdate` overrides local WAU registry values.
2. Optional `WAU_ListPath` (URL, UNC, or local) stays WAU's list source. UpdateDock reads the resulting local lists and never rewrites them.
3. Local `C:\ProgramData\UpdateDock\config.json` is created only when missing, so upgrades keep the existing file. `centralConfigUrl` is applied only on that first write.

```powershell
.\wau-mod\Install-UpdateDockWauMod.ps1
```

See [`wau-mod/README.md`](wau-mod/README.md) for the 2-minute Intune add-on.

## Intune

```powershell
# After staging / building:
.\intune\New-IntunePackage.ps1
```

| Script | Purpose |
| --- | --- |
| `intune/Install-UpdateDock.ps1` | Copies the worker, sets ProgramData ACLs, registers the SYSTEM task |
| `intune/Uninstall-UpdateDock.ps1` | Removes tasks and program files |
| `intune/Detect-UpdateDock.ps1` | Win32 detection |
| `intune/New-IntunePackage.ps1` | Stages payload and wraps `.intunewin` when the Content Prep Tool is present |

Install command:

```text
powershell.exe -ExecutionPolicy Bypass -File intune\Install-UpdateDock.ps1
```

## CI

`.github/workflows/windows-ci.yml` runs on `windows-latest`: JSON schema validation, frontend tests and build, `cargo check` / `cargo test`, PowerShell parse + Pester for the worker and WAU mod, a Tauri Windows bundle, and both standalone and WAU mod packages.
