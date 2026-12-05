"""Verify the local addendum without extracting any files."""

import csv
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
import sys
import tarfile


ROOT = Path(__file__).resolve().parent
BLOCK = 8 * 1024 * 1024


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha256(stream):
    digest = hashlib.sha256()
    for block in iter(lambda: stream.read(BLOCK), b""):
        digest.update(block)
    return digest.hexdigest()


def inventory():
    grouped = defaultdict(dict)
    with (ROOT / "manifests/FILES.csv").open(newline="", encoding="utf-8") as source:
        for row in csv.DictReader(source):
            files = grouped[row["payload"]]
            require(row["path"] not in files, f"Duplicate inventory path {row['path']}")
            files[row["path"]] = row
    return grouped


def verify_tar(path, payload, expected):
    checked = set()
    counts = Counter()
    with tarfile.open(path, "r|gz") as archive:
        for member in archive:
            name = member.name
            row = expected.get(name)
            require(row is not None and name not in checked, f"Unexpected archive entry {name}")
            require(name.split("/", 1)[0] == payload["archive_root"], f"Unexpected archive root {name}")
            require(member.mode == int(row["mode"], 8), f"Mode mismatch for {name}")
            kind = row["kind"]
            if kind == "files":
                require(member.isfile() and member.size == int(row["size"]), f"Wrong type or size for {name}")
                with archive.extractfile(member) as stream:
                    require(sha256(stream) == row["sha256"], f"SHA-256 mismatch for {name}")
                counts["logical_file_bytes"] += member.size
            elif kind == "directories":
                require(member.isdir(), f"Wrong type for {name}")
            elif kind == "symlinks":
                require(member.issym() and member.linkname == row["link_target"], f"Wrong symlink for {name}")
            else:
                raise ValueError(f"Unknown inventory entry kind {kind}")
            counts[kind] += 1
            checked.add(name)
    require(checked == expected.keys(), f"Missing archive entries in {path.name}")
    require(all(counts[key] == payload[key] for key in ("files", "directories", "symlinks", "logical_file_bytes")),
            f"Inventory totals disagree for {path.name}")
    print(f"Verified {counts['files']:,} files, {counts['directories']:,} directories and {counts['symlinks']} symlinks in {path.name}")


def verify():
    payloads = json.loads((ROOT / "manifests/PAYLOADS.json").read_text(encoding="utf-8"))
    archive_dir = ROOT / "archives"
    actual = {path.name for path in archive_dir.iterdir()}
    expected = {row["name"] for row in payloads}
    require(actual == expected and len(expected) == len(payloads), "Payload filenames differ from the manifest")
    grouped = inventory()
    require(set(grouped) == {row["name"] for row in payloads if "archive_root" in row}, "Archive inventories differ")
    for payload in payloads:
        path = archive_dir / payload["name"]
        require(path.is_file() and not path.is_symlink(), f"Missing or invalid payload {path.name}")
        require(path.stat().st_size == payload["bytes"], f"Wrong size for {path.name}. Fetch Git LFS content and retry.")
        with path.open("rb") as stream:
            require(sha256(stream) == payload["sha256"], f"SHA-256 mismatch for {path.name}")
        if "archive_root" in payload:
            verify_tar(path, payload, grouped[path.name])
        else:
            print(f"Verified original ZIP bytes in {path.name}")
    print(f"Verified all {len(payloads)} local addendum payloads and their SHA-256 hashes.")


if __name__ == "__main__":
    try:
        verify()
    except (OSError, ValueError, KeyError, tarfile.TarError) as error:
        print(f"Local addendum verification failed: {error}", file=sys.stderr)
        sys.exit(1)
