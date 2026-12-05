# Local files added to the handoff

These snapshots on canonical `main` supplement the original 13-part handoff and the browsable screenshot corpus. Together, the four new Git LFS payloads occupy 503,112,784 bytes.

| Payload | Source | Contents |
| --- | --- | --- |
| `managed-projects.tar.gz` | `.ggjavaez/projects/` in the main checkout | The complete local tree, including 52,670 files |
| `reference-convergence-qa-checkout.tar.gz` | `.ggjavaez/qa/reference-convergence-checkout/` in the main checkout | All 3,035 files and two symlinks, including the seven local QA files |
| `september-extracted-GGJavaEZ.tar.gz` | `~/Downloads/Downloads 9-1-26/GGJavaEZ/` | All 38 files in the extracted September original |
| `GGJavaEZ-multiagent-ready.zip` | `~/Downloads/Downloads 9-1-26/GGJavaEZ-multiagent-ready.zip` | The original ZIP, byte for byte |

[Payload hashes](manifests/PAYLOADS.json) and the [entry inventory](manifests/FILES.csv) record sizes, SHA-256 hashes, directory entries, and symlink targets. The QA checkout was at `cd4bd85d4f1221b2cecb6babdd6227ccfe058e24`. Its Git worktree pointer and symlinks retain their original targets. Use a separate fresh Git clone to run the product.

## Download and verify

Run these commands from a clone of `main` with Git LFS and Python available. The include filter fetches just these four archives if other LFS content has yet to download.

```bash
git lfs pull --include="handoff/local-addendum/archives/**" --exclude="" origin
python3 handoff/local-addendum/verify.py
```

On Windows, run `py -3 handoff/local-addendum/verify.py` if using the Python launcher. Verification reads each archived file without extracting it.

## Recover the snapshots

From the repo on macOS or Linux, extract into a new directory. The original ZIP remains available under [archives](archives/).

```bash
mkdir ../GGJavaEZ-local-addendum
tar -xzf handoff/local-addendum/archives/managed-projects.tar.gz -C ../GGJavaEZ-local-addendum
tar -xzf handoff/local-addendum/archives/reference-convergence-qa-checkout.tar.gz -C ../GGJavaEZ-local-addendum
tar -xzf handoff/local-addendum/archives/september-extracted-GGJavaEZ.tar.gz -C ../GGJavaEZ-local-addendum
```

The three top-level folders are `projects/`, `reference-convergence-checkout/`, and `GGJavaEZ/`. Historical filenames such as `Aux.java` are easiest to extract on macOS or Linux.
