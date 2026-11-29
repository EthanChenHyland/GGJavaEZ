#!/usr/bin/env python3
"""Restore explicitly selected, non-tracked GGJavaEZ evidence to its old paths."""
import argparse
import csv
import hashlib
from pathlib import Path
import shutil
import subprocess
import sys

def digest(path):
    hashed = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(4 * 1024 * 1024), b""):
            hashed.update(chunk)
    return hashed.hexdigest()

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--repo", type=Path, required=True)
parser.add_argument("--prefix", type=Path, action="append", required=True)
options = parser.parse_args()
base = Path(__file__).resolve().parent
package = base.parent
repo = options.repo.resolve(strict=True)
if not (repo / "package.json").exists():
    parser.error("--repo must be the GGJavaEZ repository root")
if any(prefix.is_absolute() or ".." in prefix.parts or prefix == Path(".")
       for prefix in options.prefix):
    parser.error("pass one or more explicit, safe repository-relative prefixes")
tracked = {line.decode("utf-8") for line in
           subprocess.check_output(["git", "ls-files", "-z"], cwd=repo).split(b"\0")}
seen = set()
counts = {"restored": 0, "matching": 0, "tracked": 0, "conflicts": 0}

for name in ("EVIDENCE.csv", "SCREENSHOTS.csv", "VIDEOS.csv"):
    with (base / name).open(newline="", encoding="utf-8") as stream:
        for row in csv.DictReader(stream):
            if not row["original_repo_relative_path"] or row["archive_member"]:
                continue
            rel = Path(row["original_repo_relative_path"])
            if not any(rel == prefix or rel.is_relative_to(prefix) for prefix in options.prefix):
                continue
            if rel.is_absolute() or ".." in rel.parts or rel in seen:
                continue
            seen.add(rel)
            if rel.as_posix() in tracked:
                counts["tracked"] += 1
                continue
            source = (package / row["archive_relative_path"]).resolve()
            target = repo / rel
            if (not source.is_relative_to(package)
                    or target.resolve() != target
                    or not source.is_file()
                    or digest(source) != row["sha256"]):
                print(f"Unsafe path or mismatched source hash: {rel}", file=sys.stderr)
                counts["conflicts"] += 1
                continue
            if target.exists():
                if target.is_file() and digest(target) == row["sha256"]:
                    counts["matching"] += 1
                else:
                    print(f"Existing file differs: {rel}", file=sys.stderr)
                    counts["conflicts"] += 1
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with source.open("rb") as src, target.open("xb") as dst:
                shutil.copyfileobj(src, dst)
            counts["restored"] += 1

for label, n in counts.items():
    print(f"{label} {n}")
sys.exit(bool(counts["conflicts"]))
