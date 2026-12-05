"""Verify final Mac backup objects downloaded with Git LFS."""

import argparse
from collections import Counter
from contextlib import contextmanager
import gzip
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tarfile

ROOT = Path(__file__).resolve().parent


def sha256(stream):
    digest = hashlib.sha256()
    for block in iter(lambda: stream.read(1024 * 1024), b""):
        digest.update(block)
    return digest.hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


@contextmanager
def open_archive(path, encrypted, key_file):
    if not encrypted:
        with tarfile.open(path, "r|gz") as archive:
            yield archive
        return
    require(key_file is not None, f"{path.name} requires --key-file")
    command = [
        "openssl", "enc", "-d", "-aes-256-cbc", "-pbkdf2", "-iter", "600000",
        "-pass", f"file:{key_file}", "-in", str(path),
    ]
    with subprocess.Popen(command, stdout=subprocess.PIPE) as process:
        try:
            with tarfile.open(fileobj=process.stdout, mode="r|gz") as archive:
                yield archive
            while process.stdout.read(1024 * 1024):
                pass
            require(process.wait() == 0, f"Decryption failed for {path.name}")
        finally:
            if process.poll() is None:
                process.kill()


def verify(key_file):
    payloads = json.loads((ROOT / "ARCHIVES.json").read_text(encoding="utf-8"))
    expected = {}
    counts = Counter()
    paths = set()
    with gzip.open(ROOT / "MAC-FILES.jsonl.gz", "rt", encoding="utf-8") as index:
        for line in index:
            row = json.loads(line)
            path, _, _, kind = row[:4]
            require(path not in paths, f"Duplicate inventory path {path}")
            paths.add(path)
            counts[kind] += 1
            if kind == "file":
                size, digest, prior_copy = row[4:]
                if prior_copy is None:
                    require(digest not in expected or size == expected[digest], f"Conflicting size for {path}")
                    expected[digest] = size
                else:
                    counts["prior copy"] += 1

    for payload in payloads:
        path = ROOT / "archives" / payload["name"]
        require(path.is_file() and path.stat().st_size == payload["size"], f"Wrong size for {path.name}. Run Git LFS pull.")
        with path.open("rb") as stream:
            require(sha256(stream) == payload["sha256"], f"Archive SHA-256 mismatch for {path.name}")
        if path.suffix == ".bundle":
            print(f"Verified {path.name}")
            continue
        count = 0
        with open_archive(path, payload.get("encrypted", False), key_file) as archive:
            for member in archive:
                digest = member.name
                require(member.isfile() and expected.get(digest) == member.size, f"Unexpected archive entry {digest}")
                with archive.extractfile(member) as stream:
                    require(sha256(stream) == digest, f"File SHA-256 mismatch for {digest}")
                del expected[digest]
                count += 1
        require(count == payload["contents"], f"Wrong object count for {path.name}")
        print(f"Verified {path.name} and {count:,} file contents", flush=True)

    require(not expected, f"{len(expected)} file contents are missing")
    print(f"Verified all {len(payloads)} payloads. The inventory covers {sum(counts[k] for k in ('file', 'link', 'directory')):,} local entries.")
    print(f"{counts['prior copy']:,} file locations point to a verified earlier archive.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--key-file", type=Path, help="Private GitHub recovery key for encrypted archives")
    args = parser.parse_args()
    try:
        verify(args.key_file)
    except (OSError, ValueError, KeyError, tarfile.TarError) as error:
        print(f"Final Mac backup verification failed: {error}", file=sys.stderr)
        sys.exit(1)
