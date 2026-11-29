# One-command setup on macOS

```bash
curl -fsSL https://raw.githubusercontent.com/EthanChenHyland/GGJavaEZ/main/bootstrap-new-mac.sh | /bin/bash
```

Open Terminal and paste the command. The default directory is `~/Developer/GGJavaEZ`. To use a different directory, pass it to the shell running the bootstrap.

```bash
curl -fsSL https://raw.githubusercontent.com/EthanChenHyland/GGJavaEZ/main/bootstrap-new-mac.sh | GGJAVAEZ_DIR="$HOME/VSCode/GGJavaEZ" /bin/bash
```

For an existing checkout, double-click [SETUP-GGJAVAEZ.command](../SETUP-GGJAVAEZ.command) in Finder. It runs the same setup in that checkout and keeps Terminal open if setup stops with an error.

## Requirements

- macOS with Apple's Command Line Tools or Xcode. If the tools are missing, setup opens Apple's installer. Finish that installation and paste the setup command again.
- Git LFS, Python 3.9 or newer, Node 24 with npm, and a complete JDK 17, 21, or 26. Setup uses working installations first. When needed, an existing Homebrew installation supplies `git-lfs`, Python, `node@24`, or the preferred JDK `openjdk@21`. If Homebrew is missing, use the [official Homebrew installation instructions](https://brew.sh/) or install the missing tool yourself, then rerun. Apple or Homebrew may require your authorization. The bootstrap runs as your user and leaves the system Java and shell defaults alone.
- Network access to GitHub and npm. The public HTTPS clone normally needs no GitHub sign-in. An existing SSH clone or a network that requires authentication may require your normal GitHub credentials. Follow Git's instructions without putting credentials in the setup command.
- About **60 GB free** for a new checkout, including a roughly 23.5 GB LFS cache, the hydrated working tree, dependencies, and build outputs. Setup checks free space before cloning and again before downloading. For an existing checkout, the check accounts for materialized files and cache objects already present.

## What completion looks like

The checkout ends on `main` with `HEAD` equal to `origin/main`. Setup installs the local Git LFS filters and downloads and verifies the full screenshot and reference corpus. It restores the five root reference PNGs as untracked files and streams the 13 archive chunks through SHA-256 verification. It installs dependencies with `npm ci` from the project's lockfile, verifies a complete JDK, and runs `typecheck`, `typecheck:reference`, `lint`, and `build`. Completion prints the absolute checkout path, how to reuse the chosen JDK, and the path to the [Claude Code blocker prompt](CLAUDE-BLOCKER-PROMPT.md). VS Code and Claude Code are optional and setup does not start an agent.

## Optional complete handoff extraction

The standard setup keeps the verified archive parts in place. For videos, QA, or memory evidence in the fully extracted handoff, allow about **50 GB of additional free space** and run this command.

```bash
curl -fsSL https://raw.githubusercontent.com/EthanChenHyland/GGJavaEZ/main/bootstrap-new-mac.sh | GGJAVAEZ_RESTORE_HANDOFF=1 /bin/bash
```

Extraction creates `GGJavaEZ-handoff-restore/` beside the checkout. A rerun recognizes a complete restore created by setup for the same archive. If that directory already holds a manual or incomplete restore, setup stops and preserves it. See [manual recovery](NEW-COMPUTER.md) for an alternate extraction destination.

## Rerunning setup

Rerun the same command after a dependency installation, interrupted download, or network error. Setup reuses downloaded LFS objects, keeps correctly restored references, and reuses an installed npm tree when the lockfile and tools match and npm validates the tree. It stops on tracked changes, a Git operation already in progress, or local `main` commits outside `origin/main`. Resolve the reported Git state before retrying. Untracked files remain in place. If a checkout update would overwrite one, Git stops.
