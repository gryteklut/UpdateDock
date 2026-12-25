# UpdateDock agent notes

Internal notes for coding agents. Public readers should use [`README.md`](README.md).

## Architecture

UpdateDock is a Windows 11 tray flyout over two engines:

| Layer | Path | Role |
| --- | --- | --- |
| Flyout | `app/` | Tauri v2 + React. 256px frosted-glass tray popover. The same frontend runs as a Vite web preview with a mock WAU engine. |
| WAU adapter | `app/src-tauri/src/wau.rs` | Rust reader for an existing Winget-AutoUpdate install. Detects WAU, reads logs and policy, and builds flyout state. |
| Standalone worker | `worker/` | PowerShell 5.1/7 SYSTEM worker. Finds `winget.exe`, applies allowlist/blocklist, upgrades silently, and writes `C:\ProgramData\UpdateDock\state.json`. |
| WAU mod | `wau-mod/` | Installs the tray app onto WAU. Creates local `config.json` only when missing. Never rewrites `excluded_apps.txt`. |
| Intune | `intune/` | Standalone install, uninstall, detection, and packaging. |

The tray app auto-detects WAU and uses it as the engine. If WAU is absent, the standalone worker is the engine.

Standalone state and logs live in `C:\ProgramData\UpdateDock\`. SYSTEM can write them; Users can read them. User actions go to `signals\user-actions.json`. In WAU mode the flyout reads WAU logs and policy instead.

## UX and design rules

These are non-negotiable:

- Flyout is **256px** wide, Windows 11 Acrylic/Mica: Segoe UI Variable Text, 8px corners, acrylic tint, inner highlight. Calm height is about 48px.
- User-facing copy has **zero tech jargon**. No WAU, policy, Intune, Winget, or version numbers in the flyout.
- **Hide failures** from the flyout and tray. Keep logging them in `state.json` and WAU/worker logs. History shows successful updates only. Header and tray show only **Updating apps** (blue) or **Up to date** (green).
- If an app is open, apply a **silent hidden deferral**. Never kill the process. The flyout stays quiet.
- Follow `impeccable/distill`: strip unused chrome, progressive disclosure, no decorative hairlines.
- Follow Modern Web Guidance: `linear()` springs in `--spring-flyout` and `--spring-check` with an `ease-out` fallback; springs only on compositor properties; `interpolate-size: allow-keywords` and `block-size: 0 → auto` drawers; `@starting-style` plus separate `transition-behavior: allow-discrete`.
- Keep WCAG AA contrast, `:focus-visible`, `aria-live`, and keyboard support.

## Preserved refs

Do not delete or rewrite these:

- Branch `backup/m2-tray-flyout`
- Tag `m2-tray-flyout`
- Tag `m3-minimal`
- Tag `m4-glass`

## Build and test

```bash
cd app
npm test
npm run build
VITE_BASE_PATH=/UpdateDock/ npm run build
```

```bash
cd app/src-tauri
cargo check
cargo test
```

```powershell
Invoke-Pester worker/tests
Invoke-Pester wau-mod/tests
```

Default Vite `base` is `/` so Tauri and the Grok Build preview stay unaffected. GitHub Pages builds with `VITE_BASE_PATH=/UpdateDock/`. Public assets must use `import.meta.env.BASE_URL` or Vite-imported paths.

Windows CI is `.github/workflows/windows-ci.yml`. GitHub Pages is `.github/workflows/pages.yml`.
