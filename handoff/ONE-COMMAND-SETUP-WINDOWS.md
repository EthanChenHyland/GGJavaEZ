# One-command setup on Windows

Open Windows PowerShell 5.1 or PowerShell 7 and paste:

```powershell
irm https://raw.githubusercontent.com/EthanChenHyland/GGJavaEZ/main/bootstrap-windows.ps1 | iex
```

The native checkout goes to `$env:USERPROFILE\Developer\GGJavaEZ`. For an existing checkout, double-click [SETUP-GGJAVAEZ-WINDOWS.cmd](../SETUP-GGJAVAEZ-WINDOWS.cmd). The launcher applies execution policy only to the PowerShell process it starts and pauses on failure.

To choose another directory or drive, set the variable in the same PowerShell window before setup:

```powershell
$env:GGJAVAEZ_DIR = 'D:\Code\GGJavaEZ'
irm https://raw.githubusercontent.com/EthanChenHyland/GGJavaEZ/main/bootstrap-windows.ps1 | iex
```

## Requirements and first run

- Allow **about 60 GB free** on a local drive before the first checkout. This covers the **23.5 GB** LFS cache, hydrated working files, npm dependencies, and build output. Setup prints the target and available space before cloning, and accounts for downloaded data on a rerun.
- Setup uses Git for Windows and Git LFS, Python **3.9+**, Node **24** and npm, and a complete **JDK 17, 21, or 26**. It prefers JDK 17 and verifies matching `java` and `javac` with the project's own JDK detector. It sets `JAVA_HOME` for the current process and prints the selected JDK path.
- If a tool is missing, setup uses the official packages in [Microsoft WinGet](https://learn.microsoft.com/windows/package-manager/winget/), including Python 3.13 and Eclipse Temurin 17. If WinGet is unavailable, install Microsoft App Installer or the named tool yourself, then rerun. An individual installer can request UAC approval. If Windows has not refreshed PATH, open a new PowerShell window and rerun.
- GitHub and npm require network access. The HTTPS repository is public. Existing SSH clones and managed networks can require the usual GitHub authentication. Follow Git's prompt without putting credentials in the bootstrap command.

Setup checks fast-forward ancestry, pulls every LFS object, checks the full screenshot and reference corpus, restores the five root PNGs as untracked files, and streams the 13 archive parts through the existing hash verifier. It uses `npm ci` with `package-lock.json`, then runs `typecheck`, `typecheck:reference`, `lint`, and `build`. It prints the checkout path and SHA when `HEAD`, `main`, and `origin/main` agree. Open that directory in Claude Code and use the [independent blocker prompt](CLAUDE-BLOCKER-PROMPT.md).

## Windows path lengths

The longest tracked path is also the longest canonical screenshot path at **176 characters**.

```text
evidence/screenshots/files/reference-exact/01/real-int-array-uses-shared-World-Focus-keeps-indexed-writes---01d14dd15d33efeaa63e43d20929a21fa0518cf66b9c6e389d246d731849b422.png
```

For example, under `C:\Users\Test User\Developer\GGJavaEZ` that path is **214 characters**. Setup enables Git for Windows `core.longpaths` in this checkout from clone time and caps projected tracked file paths at **240 characters** to keep room under the legacy Win32 limit. If your profile path exceeds the budget, choose a shorter local path such as `C:\Dev\GGJavaEZ` explicitly. The normal checkout uses the existing Windows path policy. [Microsoft file path limits](https://learn.microsoft.com/windows/win32/fileio/maximum-file-path-limitation)

## Optional full handoff extraction

Normal setup verifies the archive in place. To reconstruct and extract it as well, use an NTFS drive and allow about **50 GB more** free. Opt in explicitly:

```powershell
$env:GGJAVAEZ_RESTORE_HANDOFF = '1'
irm https://raw.githubusercontent.com/EthanChenHyland/GGJavaEZ/main/bootstrap-windows.ps1 | iex
```

Output goes to `GGJavaEZ-handoff-restore` beside the checkout. The extractor preserves historical paths up to 310 characters relative to the archive root and archived names such as `Aux.java` via extended Win32 paths. Windows Explorer and tools limited to conventional Win32 paths may be unable to open or remove those historical paths directly. The setup recognizes a completed restore it created. If the destination is already occupied by another restore, choose a different destination with the standalone helper or leave the existing directory in place and run the standard setup.

The standalone helpers can be run from the checkout with a process-scoped policy. Python 3.9 or later must already be installed.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\handoff\scripts\restore-root-references.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\handoff\scripts\verify-handoff.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\handoff\scripts\restore-handoff.ps1 -OutputDirectory 'D:\Archive\GGJavaEZ-handoff-restore'
```

## Reruns and troubleshooting

Run the same command after an interrupted transfer or tool installation. Setup reuses downloaded LFS objects, verifies existing root images, and reuses the npm dependency tree when the lockfile and tools match. If it reports tracked changes, preserve them by committing or stashing before retrying. Git also stops if switching or updating would overwrite an untracked file. An existing root image with different bytes is preserved and reported.

The startup message prints the current directory selection and drive capacity. Initial checkout and verification can take time on a machine scanning tens of thousands of images. Leave Windows Defender and your managed security settings enabled.

The [manual Windows smoke workflow](../.github/workflows/windows-bootstrap.yml) uses a reduced corpus and 13-part fixture archive, with a separate GitHub LFS download of the longest screenshot and all committed references. It keeps the 23.5 GB payload out of normal CI runs.
