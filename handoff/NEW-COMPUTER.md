# Recover GGJavaEZ on a new computer

Check [the cleanup receipt](SAFE-TO-CLEAN-OLD-COMPUTER.md) before relying on canonical `main` as your only copy.

Use the [Windows one-command setup](ONE-COMMAND-SETUP-WINDOWS.md) or the [macOS one-command setup](ONE-COMMAND-SETUP.md). Existing checkouts can use the [Windows launcher](../SETUP-GGJAVAEZ-WINDOWS.cmd) or the [macOS launcher](../SETUP-GGJAVAEZ.command). The commands below are available for manual recovery.

Install Git LFS and Python 3.9 or later. Run these commands from the directory that should contain the checkout and restored handoff. The default restore destination is a new sibling of the checkout.

```bash
git lfs install
GIT_LFS_SKIP_SMUDGE=1 git clone https://github.com/EthanChenHyland/GGJavaEZ.git
cd GGJavaEZ
git switch main
git lfs pull
git status
git rev-parse HEAD
git rev-parse origin/main
python3 evidence/scripts/corpus.py verify
./handoff/scripts/restore-root-references.sh
```

The screenshots and references are available under `evidence/` after `git lfs pull`. To recover videos, QA and memory evidence, and the complete original handoff, run the archive commands below.

```bash
./handoff/scripts/verify-handoff.sh
./handoff/scripts/restore-handoff.sh
```

The [local addendum](local-addendum/README.md) has the complete managed-project tree, the local QA checkout, and the September ZIP and extracted folder. Run `python3 handoff/local-addendum/verify.py` after Git LFS downloads the addendum.

The [final Mac checkout backup](final-mac/README.md) contains the remaining local QA reports, raw test traces, and worktree files. Its index records their original paths and locates files already preserved by the earlier archives.

The restore command creates `../GGJavaEZ-handoff-restore/GGJavaEZ-handoff.tar.gz` and `../GGJavaEZ-handoff-restore/GGJavaEZ-handoff/`. For another location, pass a new directory to the restore command. The reference helper defaults to the committed evidence copies and also accepts an extracted handoff directory.

Windows PowerShell equivalents for verification, extraction, and root-reference restoration are listed in the [Windows setup guide](ONE-COMMAND-SETUP-WINDOWS.md).

```bash
./handoff/scripts/restore-handoff.sh /path/to/new-restore-directory
./handoff/scripts/restore-root-references.sh /path/to/new-restore-directory/GGJavaEZ-handoff
```

The reference helper verifies all 18 hashes and leaves the five root PNGs untracked. Keep those five out of subsequent Git staging. Verify them from the repository root at any time.

```bash
LC_ALL=C shasum -a 256 -c handoff/manifest/REFERENCE-CHECKOUT-SHA256.txt
git ls-files --others --exclude-standard -- 'ChatGPT Image*.png'
```

Use the archived [workspace instructions](manifest/RESTORE-INSTRUCTIONS.md) for Node, Java, original ignored QA paths, and the historical Git bundle. Those instructions preserve the original handoff and its historical branch. Use `origin/main` for the current checkout. The preserved measurements remain tied to product commit `33871928e070b79ba5484238eef52c34d0095e66`.

The candidate is **NOT READY**. Run the [independent blocker prompt](CLAUDE-BLOCKER-PROMPT.md) in Claude Code after restoring the evidence. The final product audit remains closed while the fixed blockers are open.
