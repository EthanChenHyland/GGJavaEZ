# Restore GGJavaEZ on a new computer

The durable application checkpoint is commit `33871928e070b79ba5484238eef52c34d0095e66` on `origin/reference-convergence`. The companion handoff folder contains local QA evidence and project files. This is a preservation checkpoint. **Candidate verdict — NOT READY.**

## Verify the evidence package

Keep the folder outside the Git checkout. If you received the compressed archive, extract it with `tar -xzf /path/to/GGJavaEZ-handoff.tar.gz -C /path/to/destination`. Set `HANDOFF` to the extracted folder, then check the manifest.

```sh
HANDOFF="$HOME/Desktop/GGJavaEZ-handoff"
export HANDOFF
(cd "$HANDOFF" && LC_ALL=C shasum -a 256 -c manifests/SHA256SUMS.txt)
```

## Fresh clone

```sh
git clone https://github.com/EthanChenHyland/GGJavaEZ.git
cd GGJavaEZ
git fetch origin
git switch reference-convergence
git pull --ff-only
```

## Existing clone

From the existing GGJavaEZ checkout, preserve any local changes before switching branches. Restore evidence after the checkout is on the expected commit.

```sh
git status --short --branch
git fetch origin
git switch reference-convergence
git pull --ff-only
```

## Verify Git

Run these from the repository root.

```sh
test "$(git branch --show-current)" = reference-convergence
test "$(git rev-parse HEAD)" = 33871928e070b79ba5484238eef52c34d0095e66
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/reference-convergence)"
test "$(git rev-parse origin/main)" = cd4bd85d4f1221b2cecb6babdd6227ccfe058e24
test "$(git rev-parse main)" = "$(git rev-parse origin/main)"
test -z "$(git status --porcelain --untracked-files=no)"
git status --short --branch
```

If the existing clone lacks a local `main` branch, verify `origin/main` at the recorded SHA. If the reference-convergence remote has advanced since this handoff, inspect the changes before relying on the older evidence. A detached checkout at the recorded SHA can reproduce the checkpoint without resetting your local branch.

## Install and Java

The checkout uses npm and `package-lock.json`. The source machine used Node `v24.22.1` and npm `11.19.1`. Use `npm ci` to install the recorded dependencies.

```sh
node -v
npm -v
npm ci
java -version
javac -version
/usr/libexec/java_home -V
npm run typecheck
```

The last native qualification used Azul Zulu JDK 26.0.2.1. Pass 6 previously verified instrumented Run and Debug on JDK 17 and 26, and the source machine had Azul Zulu 17.0.20.1 registered. Select a complete JDK in the IDE's **Configure JDK** dialog or set `JAVA_HOME` to its new-machine path before launching `npm run dev`. JDK 21+ is required for the optional JDT language service. For browser QA, install Google Chrome and use the existing Playwright Chrome channel. The repository README documents the pinned language-service setup. If Maven or Gradle are needed, see `node scripts/setup-build-tools.mjs` or set the documented `GGJAVA_MAVEN_PATH` and `GGJAVA_GRADLE_PATH` overrides locally. Reinstall Java and these tools on the new computer.

## Restore references

The five `ChatGPT Image*.png` files are authoritative local references. Copy them to the repository root without staging them. The other 13 authoritative references come with the Git checkout and are also in the handoff. Verify all 18 using their original checkout-relative paths.

```sh
cp -pn "$HANDOFF"/references/ChatGPT\ Image*.png .
LC_ALL=C shasum -a 256 -c "$HANDOFF/manifests/REFERENCE-CHECKOUT-SHA256.txt"
git ls-files --others --exclude-standard -- 'ChatGPT Image*.png'
git status --short --branch
```

The untracked listing should show five PNGs. Check any hash mismatch before proceeding. Keep the package originals.

## Restore screenshots and diagnostic evidence

Keep screenshots, video, and heap captures in the handoff by default. `SCREENSHOTS.csv` and `VIDEOS.csv` map each original path to its byte-identical archived copy. A row with an archive member identifies an extracted frame or stream inside an original ZIP. The handoff keeps those extracted files without rehydrating the original Playwright trace container. `EVIDENCE.csv` maps local QA, performance, memory and portable project files the same way.

Use the following from the checked-out repository when a test needs original ignored paths.

```sh
python3 "$HANDOFF/manifests/restore_evidence.py" --repo "$PWD" \
  --prefix '.ggjavaez/qa/v12-p5_5/payloads' \
  --prefix 'test-results/reference-pass62'
```

The script verifies hashes and skips Git-tracked destinations and ZIP member rows. It leaves an existing matching file in place and reports conflicts instead of overwriting. Add explicit prefixes such as `test-results/reference-pass61`, `test-results/reference-pass6`, `.ggjavaez/qa/reference-exact`, or `docs/checkpoints/reference-exact/captures` when those datasets are needed. The fixed browser corpus uses `.ggjavaez/qa/v12-p5_5/payloads/02-arrays-cycles-collections.json`. Use `--prefix .ggjavaez/projects` separately if you need to restore preserved managed-project sources. For a separate local workspace, set `GGJAVA_WORKSPACE` and copy the selected source project folders to its `projects/` directory. Tool installations, editor metadata and machine settings are rebuilt locally.

Start diagnosis with the tracked Pass 6.2 checkpoint, then consult the preserved native gate, real-prefix phase measurements, V8 controls, and candidate retention reports. The file map identifies these by original path, including:

- `test-results/reference-pass62/qualification/browser/browser-world-performance.json`
- `test-results/reference-pass62/event-range/node/modern-world-performance.json`
- `test-results/reference-pass62/qualification/replay/`
- `test-results/reference-pass62/control/`
- `test-results/reference-pass62/qualification/action-pair/`

The independent local historical branch, if needed for archaeology, can be recovered from the archive's `qa-evidence/historical-git/codex-ide-shell.bundle`. Its parent already exists in the checkout.

```sh
git bundle verify "$HANDOFF/qa-evidence/historical-git/codex-ide-shell.bundle"
git fetch "$HANDOFF/qa-evidence/historical-git/codex-ide-shell.bundle" \
  refs/heads/codex/ide-shell:refs/heads/codex/historical-ide-shell
```

## Current blockers and next step

| Gate | Fixed measurement | Budget |
| --- | ---: | ---: |
| Seek p50 | 66.57 ms | ≤55 ms |
| Home p95, full suite | 155.21 ms | ≤152 ms |
| 200-event generated presentation retention | 150.13% | ≤25% |
| 5,000-event generated presentation retention | 28.67% | ≤25% |

The matched candidate repeat cleared Home p95 at 126.67 ms. Seek p95 passed at 87.46 ms, Focus p95 at 117.28 ms, 20,000-event retention at 23.15%, and rich semantic retention at 353.87 MiB. Preserve the original gate definitions.

> Run Claude Code as an independent performance/memory diagnostician using `manifests/NEXT-COMPUTER-BLOCKER-PROMPT.md`. Do not begin the final whole-product audit until the blocker verdict is resolved.
