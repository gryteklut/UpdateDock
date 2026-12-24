export const SAMPLE_LOGS: Record<string, string> = {
  "Mozilla.Firefox": `Found Mozilla Firefox [Mozilla.Firefox] Version 134.0
This application is licensed to you by its owner.
Microsoft is not responsible for, nor does it grant any licenses to, third-party packages.
Downloading https://download.mozilla.org/?product=firefox-134.0-ssl&os=win64&lang=en-US
Successfully verified installer hash
Starting package install...
Successfully installed
`,
  "Microsoft.VisualStudioCode": `Found Microsoft Visual Studio Code [Microsoft.VisualStudioCode] Version 1.96.4
Downloading https://vscode.download.prss.microsoft.com/dbazure/download/stable
Successfully verified installer hash
Starting package install...
Successfully installed
`,
  "Google.Chrome": `Found Google Chrome [Google.Chrome] Version 132.0.6834.84
Downloading https://dl.google.com/dl/chrome/install/googlechromestandaloneenterprise64.msi
Successfully verified installer hash
Starting package install...
Successfully installed
`,
  "7zip.7zip": `Found 7-Zip [7zip.7zip] Version 24.09
This application is licensed to you by its owner.
Microsoft is not responsible for, nor does it grant any licenses to, third-party packages.
Downloading https://www.7-zip.org/a/7z2409-x64.msi
  ██████████████████████████████  1.85 MB / 1.85 MB
Successfully verified installer hash
Starting package install...
Successfully installed
`,
  "VideoLAN.VLC": `Found VLC media player [VideoLAN.VLC] Version 3.0.22
This application is licensed to you by its owner.
Microsoft is not responsible for, nor does it grant any licenses to, third-party packages.
Downloading https://get.videolan.org/vlc/3.0.22/win64/vlc-3.0.22-win64.exe
  ██████████████████████████████  42.1 MB / 42.1 MB
Successfully verified installer hash
Starting package install...
Installer failed with exit code: 1603
Installer log is available at: C:\\ProgramData\\UpdateDock\\logs\\VideoLAN.VLC-setup.log
0x80070643 : Fatal error during installation.
`,
  "Notepad++.Notepad++": `Found Notepad++ [Notepad++.Notepad++] Version 8.7.5
Downloading https://github.com/notepad-plus-plus/notepad-plus-plus/releases/download/v8.7.5/npp.8.7.5.Installer.x64.exe
Successfully verified installer hash
Starting package install...
Successfully installed
`,
};

export function logFor(packageId: string, fallback?: string | null): string {
  return SAMPLE_LOGS[packageId] ?? fallback ?? `No log available for ${packageId}.\n`;
}
