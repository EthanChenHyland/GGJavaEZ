# Recover GGJavaEZ on a new computer

Check [the cleanup receipt](SAFE-TO-CLEAN-OLD-COMPUTER.md) before relying on this branch as your only copy.

Install Git LFS and Python 3.9 or later. Run these commands from the directory that should contain the checkout and restored handoff. The default restore destination is a new sibling of the checkout.

```bash
git lfs install
GIT_LFS_SKIP_SMUDGE=1 git clone --branch reference-convergence --single-branch https://github.com/EthanChenHyland/GGJavaEZ.git
cd GGJavaEZ
git fetch origin
git switch reference-convergence
git pull --ff-only
git lfs pull
./handoff/scripts/verify-handoff.sh
./handoff/scripts/restore-handoff.sh
./handoff/scripts/restore-root-references.sh
git status --short --branch
```

The restore command creates `../GGJavaEZ-handoff-restore/GGJavaEZ-handoff.tar.gz` and `../GGJavaEZ-handoff-restore/GGJavaEZ-handoff/`. For another location, pass a new directory to the restore command and pass its extracted handoff subdirectory to the reference helper.

```bash
./handoff/scripts/restore-handoff.sh /path/to/new-restore-directory
./handoff/scripts/restore-root-references.sh /path/to/new-restore-directory/GGJavaEZ-handoff
```

The reference helper verifies all 18 hashes and leaves the five root PNGs untracked. Keep those five out of subsequent Git staging. Verify them from the repository root at any time.

```bash
LC_ALL=C shasum -a 256 -c handoff/manifest/REFERENCE-CHECKOUT-SHA256.txt
git ls-files --others --exclude-standard -- 'ChatGPT Image*.png'
```

Use the archived [workspace instructions](manifest/RESTORE-INSTRUCTIONS.md) for Node, Java, original ignored QA paths, and the historical Git bundle. The old instructions name the original product checkpoint. Use `origin/reference-convergence` from the steps above for the migration commits. The preserved evidence remains tied to product commit `33871928e070b79ba5484238eef52c34d0095e66`.

The candidate is **NOT READY**. Run the [independent blocker prompt](CLAUDE-BLOCKER-PROMPT.md) in Claude Code after restoring the evidence. The final product audit remains closed while the fixed blockers are open.
