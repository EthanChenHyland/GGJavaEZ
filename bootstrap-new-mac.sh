#!/bin/bash
# Keep the entrypoint last so a truncated download cannot begin setup.
ggjavaez_setup() {
  set -euo pipefail

  local url=https://github.com/EthanChenHyland/GGJavaEZ.git
  local target="${GGJAVAEZ_DIR:-$HOME/Developer/GGJavaEZ}"
  local deep_restore="${GGJAVAEZ_RESTORE_HANDOFF:-0}"
  local brew='' stage='checking prerequisites'
  local payload_kib=23000000 reserve_kib=12593750 extraction_kib=48828125

  fail() {
    printf '\nGGJavaEZ setup stopped. %s\n' "$*" >&2
    printf 'Run the same setup command again after resolving this.\n' >&2
    exit 1
  }

  trap 'printf "\nGGJavaEZ setup stopped while %s. See the error above, then rerun setup.\n" "$stage" >&2' ERR

  if [[ "$(uname -s)" != Darwin ]]; then
    fail 'This bootstrap requires macOS.'
  fi
  if [[ "$deep_restore" != 0 && "$deep_restore" != 1 ]]; then
    fail 'Set GGJAVAEZ_RESTORE_HANDOFF to 0 or 1.'
  fi
  if ! xcode-select -p >/dev/null 2>&1 || ! xcrun --find git >/dev/null 2>&1; then
    xcode-select --install || true
    fail 'Complete the macOS Command Line Tools installation, then rerun setup.'
  fi
  case "$target" in
    /*) ;;
    *) target="$PWD/$target" ;;
  esac

  if command -v brew >/dev/null 2>&1; then
    brew="$(command -v brew)"
  elif [[ -x /opt/homebrew/bin/brew ]]; then
    brew=/opt/homebrew/bin/brew
  elif [[ -x /usr/local/bin/brew ]]; then
    brew=/usr/local/bin/brew
  fi
  # Finder may open Terminal without the Homebrew paths from a login shell.
  if [[ -n "$brew" ]]; then
    export PATH="$(dirname "$brew"):$PATH"
  fi

  install_formula() {
    local formula="$1" requirement="$2"
    if [[ -z "$brew" ]]; then
      fail "$requirement is required. Install it yourself or install Homebrew using https://brew.sh/ and rerun setup."
    fi
    printf 'Installing %s with Homebrew\n' "$formula"
    "$brew" install "$formula" || fail "Homebrew could not install $formula. Resolve its message above."
  }

  check_worktree() {
    local changes operation
    changes="$(git status --porcelain --untracked-files=no)"
    if [[ -n "$changes" ]]; then
      printf '%s\n' "$changes" >&2
      fail 'Tracked local changes are present. Commit or stash your work before rerunning.'
    fi
    for operation in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-apply rebase-merge sequencer; do
      if [[ -e "$(git rev-parse --git-path "$operation")" ]]; then
        fail 'A Git operation is in progress. Finish it before rerunning.'
      fi
    done
  }

  disk_info() {
    LC_ALL=C df -kP "$1" | awk 'NR == 2 && $4 ~ /^[0-9]+$/ { print $1, $4; found=1 } END { exit !found }'
  }

  check_space() {
    local path="$1" needed="$2" info available
    info="$(disk_info "$path")" || fail "Could not measure free disk space for $path."
    available="${info##* }"
    if (( available < needed )); then
      LC_ALL=C awk -v available="$available" -v needed="$needed" \
        'BEGIN { printf "Available %.1f GB. Setup needs %.1f GB free at this stage.\n", available*1024/1e9, needed*1024/1e9 }' >&2
      fail "Target $target needs more space on the volume containing $path. Free space or choose another GGJAVAEZ_DIR."
    fi
  }

  allocated_kib() {
    local volume="$1" path info
    shift
    for path in "$@"; do
      if [[ -d "$path" && ! -L "$path" ]]; then
        info="$(disk_info "$path")" || return 1
        if [[ "${info% *}" == "$volume" ]]; then
          du -sk "$path" || return 1
        fi
      fi
    done | awk '{ total += $1 } END { printf "%.0f\n", total }'
  }

  local parent repo_dir='' remote top fresh=0
  if [[ -e "$target/.git" ]]; then
    cd -P -- "$target"
    repo_dir="$PWD"
    top="$(git rev-parse --show-toplevel)" || fail 'The target does not contain a usable Git checkout.'
    [[ "$top" == "$repo_dir" ]] || fail 'Choose the root of the GGJavaEZ checkout.'
    remote="$(git remote get-url origin 2>/dev/null)" || fail 'The existing checkout needs a canonical origin remote.'
    case "${remote%.git}" in
      https://github.com/EthanChenHyland/GGJavaEZ|git@github.com:EthanChenHyland/GGJavaEZ|ssh://git@github.com/EthanChenHyland/GGJavaEZ) ;;
      *) fail 'The target is not a checkout of EthanChenHyland/GGJavaEZ. Choose another GGJAVAEZ_DIR.' ;;
    esac
    check_worktree
  else
    if [[ -e "$target" || -L "$target" ]]; then
      [[ -d "$target" && ! -L "$target" && -z "$(ls -A -- "$target")" ]] ||
        fail "The target already contains files. Choose an empty directory with GGJAVAEZ_DIR."
    fi
    fresh=1
  fi

  parent="$(dirname -- "${repo_dir:-$target}")"
  local restore_dir="$parent/GGJavaEZ-handoff-restore"
  local restore_marker="$restore_dir/.ggjavaez-setup-complete"
  local restore_requested="$deep_restore"
  if [[ "$deep_restore" == 1 && ( -e "$restore_dir" || -L "$restore_dir" ) ]]; then
    [[ -d "$restore_dir" && ! -L "$restore_dir" && -f "$restore_marker" && ! -L "$restore_marker" &&
       -d "$restore_dir/GGJavaEZ-handoff" && -f "$restore_dir/GGJavaEZ-handoff.tar.gz" ]] ||
      fail "A restore already exists at $restore_dir. Preserve it and rerun without the extraction flag, or move it before asking for a new restore."
    deep_restore=0
  fi
  if (( fresh )); then
    stage='preparing the clone directory'
    mkdir -p -- "$parent"
    check_space "$parent" "$((2 * payload_kib + reserve_kib + deep_restore * extraction_kib))"
  fi

  stage='preparing Git LFS'
  if ! git lfs version >/dev/null 2>&1; then
    install_formula git-lfs 'Git LFS'
    git lfs version >/dev/null 2>&1 || fail 'Git cannot find Git LFS after Homebrew installation.'
  fi
  stage='preparing Python'
  python_adequate() {
    command -v python3 >/dev/null 2>&1 &&
      python3 -c 'import sys; sys.exit(sys.version_info < (3, 9))' 2>/dev/null
  }
  if ! python_adequate; then
    local python_bin=''
    if [[ -n "$brew" ]]; then
      python_bin="$("$brew" --prefix python@3.13)/libexec/bin"
      export PATH="$python_bin:$PATH"
    fi
    if ! python_adequate; then
      install_formula python@3.13 'Python 3.9 or later'
    fi
    python_adequate || fail 'Python 3.9 or later must be available as python3.'
  fi
  stage='preparing Node and npm'
  node_adequate() {
    command -v node >/dev/null 2>&1 &&
      [[ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null)" == 24 ]] &&
      command -v npm >/dev/null 2>&1 && npm --version >/dev/null 2>&1
  }
  local node_bin=''
  if ! node_adequate; then
    if [[ -n "$brew" ]]; then
      node_bin="$("$brew" --prefix node@24)/bin"
      export PATH="$node_bin:$PATH"
    fi
    if ! node_adequate; then
      install_formula node@24 'Node 24 and its npm'
    fi
    node_adequate || fail 'Node 24 and npm must be available on PATH.'
  fi
  printf 'Using %s, Node %s, npm %s\n' "$(python3 --version)" "$(node --version)" "$(npm --version)"

  stage='checking out canonical main'
  if (( fresh )); then
    printf 'Cloning GGJavaEZ into %s\n' "$target"
    GIT_LFS_SKIP_SMUDGE=1 git clone --branch main --single-branch "$url" "$target" ||
      fail 'Git could not clone main. Check the error above and your GitHub access.'
    cd -P -- "$target"
    repo_dir="$PWD"
  fi
  # A repo-local installation leaves global Git configuration and custom hooks alone.
  git lfs install --local || fail 'Git LFS could not initialize the checkout. Review any existing Git hooks.'
  git fetch --no-tags origin refs/heads/main:refs/remotes/origin/main ||
    fail 'Git could not fetch main. Check the error above and your GitHub access.'
  check_worktree
  if git show-ref --verify --quiet refs/heads/main; then
    git merge-base --is-ancestor refs/heads/main refs/remotes/origin/main ||
      fail 'Local main has commits outside origin/main. Review and preserve them before rerunning.'
    if [[ "$(git branch --show-current)" != main ]]; then
      GIT_LFS_SKIP_SMUDGE=1 git switch --no-overwrite-ignore main
    fi
    GIT_LFS_SKIP_SMUDGE=1 git merge --ff-only --no-overwrite-ignore origin/main
  else
    GIT_LFS_SKIP_SMUDGE=1 git switch --no-overwrite-ignore --track -c main origin/main
  fi

  stage='finding a complete supported JDK'
  local java_setup java_home version brew_jdk=''
  if [[ -n "$brew" ]]; then
    brew_jdk="$("$brew" --prefix openjdk@21)/libexec/openjdk.jdk/Contents/Home"
  fi
  select_java() {
    node --input-type=module - "$brew_jdk" <<'JS'
import { execFileSync } from 'node:child_process';
import { detectJdk } from './server/jdk.mjs';

const homes = [];
if (process.env.JAVA_HOME) homes.push(process.env.JAVA_HOME);
for (const major of [21, 26, 17]) {
  try {
    homes.push(execFileSync('/usr/libexec/java_home', ['-F', '-v', String(major)], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim());
  } catch {
    // This JDK version is not registered with macOS.
  }
}
if (process.argv[2]) homes.push(process.argv[2]);
homes.push(undefined);
for (const home of new Set(homes)) {
  const jdk = await detectJdk(home);
  if (jdk.available && [17, 21, 26].includes(Number(jdk.version.split(/[._+]/)[0]))) {
    process.stdout.write(`${jdk.home}\n${jdk.version}`);
    process.exit(0);
  }
}
process.exitCode = 1;
JS
  }
  if ! java_setup="$(select_java)"; then
    install_formula openjdk@21 'A complete JDK 17, 21, or 26'
    java_setup="$(select_java)" || fail 'A supported JDK with matching java and javac is required.'
  fi
  java_home="${java_setup%$'\n'*}"
  version="${java_setup##*$'\n'}"
  export JAVA_HOME="$java_home"
  printf 'Verified JDK %s at %s\n' "$version" "$JAVA_HOME"

  stage='checking capacity for Git LFS and the working tree'
  local lfs_env media cache_probe cache_volume repo_volume work_kib cache_kib
  local work_needed cache_needed info
  lfs_env="$(git lfs env)"
  media="$(printf '%s\n' "$lfs_env" | sed -n 's/^LocalMediaDir=//p')"
  [[ "$media" == /* ]] || fail 'Could not determine the local Git LFS cache path.'
  cache_probe="$media"
  while [[ ! -d "$cache_probe" ]]; do cache_probe="$(dirname -- "$cache_probe")"; done
  info="$(disk_info "$cache_probe")" || fail "Could not measure disk space for $cache_probe."
  cache_volume="${info% *}"
  info="$(disk_info "$repo_dir")" || fail "Could not measure disk space for $repo_dir."
  repo_volume="${info% *}"
  if [[ -d "$media" ]]; then media="$(cd -P -- "$media" && pwd)"; fi
  work_kib="$(allocated_kib "$repo_volume" evidence/screenshots/files evidence/references handoff/archive node_modules dist)"
  cache_kib="$(allocated_kib "$cache_volume" "$media")"
  work_needed=$((payload_kib + reserve_kib - work_kib))
  cache_needed=$((payload_kib - cache_kib))
  if (( work_needed < 4000000 )); then work_needed=4000000; fi
  if (( cache_needed < 0 )); then cache_needed=0; fi
  if [[ "$repo_volume" == "$cache_volume" ]]; then
    work_needed=$((work_needed + cache_needed))
  else
    check_space "$cache_probe" "$cache_needed"
  fi
  check_space "$repo_dir" "$work_needed"
  if (( deep_restore )); then
    info="$(disk_info "$parent")" || fail "Could not measure disk space for $parent."
    if [[ "${info% *}" == "$repo_volume" ]]; then
      check_space "$parent" "$((work_needed + extraction_kib))"
    else
      check_space "$parent" "$extraction_kib"
    fi
  fi

  stage='downloading all Git LFS content'
  printf 'Downloading missing Git LFS objects. A new cache can require about 23.5 GB.\n'
  GIT_LFS_FORCE_PROGRESS=1 git lfs pull --include="" --exclude="" origin ||
    fail 'Git LFS download did not finish. Check the transfer error above and rerun to reuse completed downloads.'

  stage='verifying screenshots, references, and the archive'
  python3 evidence/scripts/corpus.py verify
  ./handoff/scripts/restore-root-references.sh
  ./handoff/scripts/verify-handoff.sh
  if [[ "$restore_requested" == 1 ]]; then
    stage='restoring the optional complete handoff'
    local archive_fingerprint
    archive_fingerprint="$(LC_ALL=C shasum -a 256 < handoff/manifest/ARCHIVE.txt)"
    if (( deep_restore )); then
      ./handoff/scripts/restore-handoff.sh
      (set -o noclobber; printf '%s\n' "$archive_fingerprint" > "$restore_marker")
    else
      [[ "$(<"$restore_marker")" == "$archive_fingerprint" ]] ||
        fail "The existing restore at $restore_dir belongs to a different archive."
      printf 'Complete handoff was already restored to %s\n' "$restore_dir"
    fi
  fi

  stage='installing locked npm dependencies'
  local stamp=node_modules/.ggjavaez-setup-lock fingerprint
  [[ ! -L node_modules && ! -L "$stamp" ]] || fail 'Move the linked node_modules or setup stamp aside before installing dependencies.'
  fingerprint="$(LC_ALL=C shasum -a 256 package.json package-lock.json &&
    node -p 'JSON.stringify([process.version, process.arch])' && npm --version)"
  if [[ -f "$stamp" && "$(<"$stamp")" == "$fingerprint" ]] &&
     npm ls --all --include=dev --offline --silent >/dev/null 2>&1; then
    printf 'Locked npm dependencies are already installed.\n'
  else
    npm ci --include=dev
    printf '%s\n' "$fingerprint" > "$stamp"
  fi

  local check head upstream
  for check in typecheck typecheck:reference lint build; do
    stage="running npm run $check"
    npm run "$check"
    printf '%s passed.\n' "$check"
  done
  stage='checking the final Git state'
  check_worktree
  head="$(git rev-parse HEAD)"
  upstream="$(git rev-parse origin/main)"
  [[ "$(git branch --show-current)" == main && "$head" == "$upstream" ]] ||
    fail 'The checkout did not finish on canonical main.'
  git status --short --branch
  printf 'HEAD %s\norigin/main %s\n' "$head" "$upstream"
  printf '\nGGJavaEZ setup is ready at %s\n' "$repo_dir"
  printf 'Git LFS, evidence, root references, npm dependencies, JDK %s, and build checks verified.\n' "$version"
  printf 'Next, open this repository in Claude Code and use %s/handoff/CLAUDE-BLOCKER-PROMPT.md\n' "$repo_dir"
  if [[ -n "$node_bin" ]]; then printf 'For other terminals, use export PATH=%q:"$PATH"\n' "$node_bin"; fi
  printf 'To use this JDK in another terminal, run export JAVA_HOME=%q\n' "$JAVA_HOME"
  if command -v code >/dev/null 2>&1; then printf 'VS Code  code %q\n' "$repo_dir"; fi
  if command -v claude >/dev/null 2>&1; then printf 'Claude Code  cd %q && claude\n' "$repo_dir"; fi
}

ggjavaez_setup "$@"
