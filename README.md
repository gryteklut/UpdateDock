# UpdateDock

A quiet Windows tray updater. UpdateDock keeps apps current in the background and shows a compact Windows 11 flyout: **Updating apps** or **Up to date**.

Live demo: [https://gryteklut.github.io/UpdateDock/](https://gryteklut.github.io/UpdateDock/)

## Screenshots

| Up to date | Updating apps | History |
| --- | --- | --- |
| ![Light resting flyout showing Up to date and 2 today](docs/screenshots/up-to-date.png) | ![Dark updating flyout showing Firefox at 62% with a progress bar](docs/screenshots/updating.png) | ![Dark expanded history showing 7-Zip, Notepad++, and Chrome](docs/screenshots/history.png) |

## Install

**WAU GUI mod** — for an existing [Winget-AutoUpdate](https://github.com/Romanitho/Winget-AutoUpdate) deployment:

```powershell
powershell.exe -ExecutionPolicy Bypass -File wau-mod\Install-UpdateDockWauMod.ps1
```

**Standalone** — UpdateDock’s own SYSTEM worker:

```powershell
powershell.exe -ExecutionPolicy Bypass -File intune\Install-UpdateDock.ps1
```

Both installers need an elevated PowerShell prompt. Intune packaging notes are in [`wau-mod/README.md`](wau-mod/README.md).

## License

UpdateDock application code is MIT-licensed. See [`LICENSE`](LICENSE).

Status and tray icons come from the **Tela** icon theme, licensed under the GNU General Public License v3.0. The full license text is in [`LICENSES/Tela-GPL-3.0.txt`](LICENSES/Tela-GPL-3.0.txt). Upstream: [vinceliuice/Tela-icon-theme](https://github.com/vinceliuice/Tela-icon-theme).
