"""Verify and restore the byte-exact GGJavaEZ November 2026 migration payload."""

import argparse
import csv
import gzip
import hashlib
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path, PurePosixPath


HANDOFF = Path(__file__).resolve().parents[1]
REPO = HANDOFF.parent
MANIFEST = HANDOFF / "manifest"
ARCHIVE = "GGJavaEZ-handoff.tar.gz"
ARCHIVE_ROOT = "GGJavaEZ-handoff"
ARCHIVE_SIZE = 13_415_656_157
ARCHIVE_SHA = "039c1417cce0b2639c7e87d695f54bbcb8eb0e11695a76e994025a5a5fb582ad"
PART_SIZE = 1024 * 1024 * 1024
PART_COUNT = (ARCHIVE_SIZE + PART_SIZE - 1) // PART_SIZE
BLOCK = 8 * 1024 * 1024
SHA_PATTERN = re.compile(r"[0-9a-f]{64}")
CHECKSUM_MANIFEST = "manifests/SHA256SUMS.txt"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(BLOCK), b""):
            digest.update(block)
    return digest.hexdigest()


def safe_path(name):
    path = PurePosixPath(name)
    require(path.parts and path.as_posix() == name and not path.is_absolute()
            and ".." not in path.parts and "\\" not in name and "\r" not in name
            and "\n" not in name and "\0" not in name, f"Unsafe path {name!r}")
    return path


def extraction_path(path):
    """Use the NT namespace for verified archive paths on Windows."""
    if os.name != "nt":
        return path
    name = str(path)
    if name.startswith("\\\\?\\"):
        return path
    if name.startswith("\\\\"):
        return Path("\\\\?\\UNC\\" + name[2:])
    return Path("\\\\?\\" + name)


def archive_parts():
    settings, parts = {}, []
    for line in (MANIFEST / "ARCHIVE.txt").read_text(encoding="utf-8").splitlines():
        fields = line.split("\t")
        if fields[0] == "chunk":
            require(len(fields) == 4, f"Invalid chunk row {line!r}")
            _, name, size, digest = fields
            index = len(parts)
            require(index < PART_COUNT and name == f"{ARCHIVE}.part-{index:03d}",
                    f"Unexpected chunk name or order {name!r}")
            length = min(PART_SIZE, ARCHIVE_SIZE - index * PART_SIZE)
            require(int(size) == length and SHA_PATTERN.fullmatch(digest),
                    f"Invalid chunk size or digest for {name}")
            parts.append((name, length, digest))
        else:
            require(len(fields) == 2 and fields[0] not in settings,
                    f"Invalid or duplicate archive setting {line!r}")
            settings[fields[0]] = fields[1]
    expected = {
        "format": "ggjavaez-handoff-v1", "archive_filename": ARCHIVE,
        "archive_size": str(ARCHIVE_SIZE), "archive_sha256": ARCHIVE_SHA,
        "archive_root": ARCHIVE_ROOT, "chunk_size": str(PART_SIZE),
        "chunk_count": str(PART_COUNT),
    }
    require(all(settings.get(key) == value for key, value in expected.items())
            and len(parts) == PART_COUNT, "Archive metadata differs from the verified checkpoint")
    return parts


def read_checksums(path):
    entries = {}
    for line in path.read_text(encoding="utf-8").split("\n"):
        if not line:
            continue
        digest, separator, name = line.partition("  ")
        require(separator and SHA_PATTERN.fullmatch(digest), f"Invalid checksum row in {path.name}")
        require(name not in entries, f"Duplicate checksum path {name}")
        safe_path(name)
        entries[name] = digest
    return entries


def handoff_inventory():
    sha_manifest = MANIFEST / "SHA256SUMS.txt"
    expected = read_checksums(sha_manifest)
    require(CHECKSUM_MANIFEST not in expected, "Checksum manifest unexpectedly refers to itself")
    expected[CHECKSUM_MANIFEST] = sha256(sha_manifest)
    inventory = {}
    with (MANIFEST / "FILES.csv").open(newline="", encoding="utf-8") as source:
        for row in csv.DictReader(source):
            name, digest = row["archive_relative_path"], row["sha256"]
            safe_path(name)
            require(name in expected and name not in inventory, f"Unexpected inventory path {name}")
            self_index = name in {CHECKSUM_MANIFEST, "manifests/FILES.csv"}
            require(digest == expected[name] or (self_index and not digest),
                    f"Inventory and checksum manifest disagree on {name}")
            size = int(row["byte_size"])
            require(size >= 0, f"Invalid size for {name}")
            inventory[name] = size, expected[name]
    require(inventory.keys() == expected.keys(), "File inventory and checksum paths differ")
    for name, (size, digest) in inventory.items():
        if name == "RESTORE-INSTRUCTIONS.md" or name.startswith("manifests/"):
            file = MANIFEST / PurePosixPath(name).name
            require(file.stat().st_size == size and sha256(file) == digest,
                    f"Copied manifest bytes disagree with the original {name}")
    require(len(inventory) == 84_322, "Unexpected inventory size")
    return inventory


def verify_chunks(parts, destination=None):
    archive_hash = hashlib.sha256()
    total = 0
    for name, length, expected in parts:
        part = HANDOFF / "archive" / name
        require(part.is_file() and not part.is_symlink(),
                f"Missing {name}. Run git lfs pull from the repository root")
        require(part.stat().st_size == length,
                f"Wrong size for {name}. Check that Git LFS downloaded the object")
        digest = hashlib.sha256()
        count = 0
        with part.open("rb") as source:
            for block in iter(lambda: source.read(BLOCK), b""):
                digest.update(block)
                archive_hash.update(block)
                count += len(block)
                if destination is not None:
                    destination.write(block)
        require(count == length and digest.hexdigest() == expected, f"Chunk checksum mismatch for {name}")
        total += count
        print(f"Verified {name} ({count:,} bytes)", flush=True)
    require(total == ARCHIVE_SIZE and archive_hash.hexdigest() == ARCHIVE_SHA,
            "Reconstructed archive length or SHA-256 is incorrect")
    print(f"Archive SHA-256 {archive_hash.hexdigest()}", flush=True)


def archived_path(name):
    path = safe_path(name)
    require(path.parts[0] == ARCHIVE_ROOT, f"Unexpected archive root in {name}")
    return PurePosixPath(*path.parts[1:])


def extract_archive(archive_path, staging, inventory):
    # Stream regular files and verify them as they are written. Keep deferred
    # hard links separate so link targets can only name verified regular files.
    staging = extraction_path(staging)
    regular, links = set(), {}
    with gzip.open(archive_path, "rb") as compressed:
        with tarfile.open(fileobj=compressed, mode="r|", bufsize=1024 * 1024) as archive:
            for member in archive:
                path = archived_path(member.name)
                if os.name == "nt":
                    # Colons would address alternate data streams even in the NT namespace.
                    require(all(not re.search(r'[<>:"|?*\x00-\x1f]', part)
                                and not part.endswith((" ", ".")) for part in path.parts),
                            f"Unsupported Windows archive filename {path}")
                target = staging / ARCHIVE_ROOT / path
                name = path.as_posix()
                if member.isdir():
                    target.mkdir(parents=True, exist_ok=True)
                    continue
                require(name in inventory and name not in regular and name not in links,
                        f"Unlisted or duplicate archive entry {name}")
                size, digest = inventory[name]
                if member.islnk():
                    link = archived_path(member.linkname).as_posix()
                    require(inventory.get(link) == (size, digest), f"Hard link inventory mismatch for {name}")
                    links[name] = link
                    continue
                require(member.isfile() and member.size == size, f"Unexpected entry type or size for {name}")
                target.parent.mkdir(parents=True, exist_ok=True)
                contents = archive.extractfile(member)
                require(contents is not None, f"Unreadable archive member {name}")
                hashed = hashlib.sha256()
                with contents, target.open("xb") as output:
                    for block in iter(lambda: contents.read(BLOCK), b""):
                        hashed.update(block)
                        output.write(block)
                require(hashed.hexdigest() == digest, f"Extracted checksum mismatch for {name}")
                target.chmod(member.mode & 0o777)
                regular.add(name)
        while compressed.read(BLOCK):
            pass  # Finish validating the gzip trailer.
    require(regular | links.keys() == inventory.keys(), "Archive and manifest inventories differ")
    for name, link in links.items():
        require(link in regular, f"Unverified regular file target for hard link {name}")
        base = staging / ARCHIVE_ROOT
        target = base / name
        target.parent.mkdir(parents=True, exist_ok=True)
        os.link(base / link, target)
    print(f"Verified {len(regular) + len(links):,} extracted files", flush=True)


def restore(output):
    inventory = handoff_inventory()
    parts = archive_parts()
    output = output.expanduser().resolve()
    require(not output.is_relative_to(REPO), "Choose an output directory outside the Git checkout")
    output = extraction_path(output)
    require(not output.exists(), f"Output already exists. Choose a new directory instead of overwriting {output}")
    output.mkdir(mode=0o700, exist_ok=False)
    with tempfile.TemporaryDirectory(prefix=".restoring-", dir=output) as staging_name:
        staging = Path(staging_name)
        archive = staging / ARCHIVE
        with archive.open("xb") as destination:
            verify_chunks(parts, destination)
        extract_archive(archive, staging, inventory)
        (staging / ARCHIVE_ROOT).rename(output / ARCHIVE_ROOT)
        archive.rename(output / ARCHIVE)
    print(f"Restored {output / ARCHIVE_ROOT}")
    print(f"Reconstructed {output / ARCHIVE}")


def restore_references(restored):
    original = read_checksums(MANIFEST / "REFERENCE-CHECKOUT-SHA256.txt")
    evidence = REPO / "evidence" / "references" / "REFERENCES.csv"
    if restored is None and evidence.is_file():
        source_root, manifest = REPO, evidence
        image_field, prefix = "canonical_evidence_path", ("evidence", "references")
    else:
        restored = restored or REPO.parent / "GGJavaEZ-handoff-restore" / ARCHIVE_ROOT
        source_root, manifest = restored.expanduser().resolve(), MANIFEST / "REFERENCES.csv"
        image_field, prefix = "archive_relative_path", ("references",)
    tracked = {
        os.fsdecode(name) for name in subprocess.check_output(["git", "ls-files", "-z"], cwd=REPO).split(b"\0")
    }
    copies = []
    with manifest.open(newline="", encoding="utf-8") as source:
        included = list(csv.DictReader(source))
    require(len(included) == len(original) == 18, "Expected 18 authoritative reference images")
    require({row["original_repo_relative_path"] for row in included} == original.keys(),
            "Reference paths disagree between manifests")
    for row in included:
        name = row["original_repo_relative_path"]
        image_rel = safe_path(row[image_field])
        digest = original[name]
        image = source_root / image_rel
        require(image_rel.parts[:-1] == prefix and image.resolve() == image
                and row["sha256"] == digest and sha256(image) == digest,
                f"Reference mismatch for {name}. Run git lfs pull when using committed evidence")
        destination = REPO / safe_path(name)
        require(destination.resolve() == destination, f"Unexpected symlink for {name}")
        if row["category"] == "UNTRACKED_REFERENCE":
            require(destination.parent == REPO and name.startswith("ChatGPT Image") and name.endswith(".png")
                    and name not in tracked, f"Unexpected tracked or non-root reference {name}")
            copies.append((image, destination))
        else:
            require(row["category"] == "TRACKED_REFERENCE" and name in tracked and sha256(destination) == digest,
                    f"Tracked reference disagrees with checkpoint {name}")
        if destination.exists():
            require(destination.is_file() and sha256(destination) == digest,
                    f"Existing reference differs. Preserve it and investigate {destination}")
    require(len(copies) == 5, "Expected five untracked root references")
    for image, destination in copies:
        if not destination.exists():
            with image.open("rb") as source, destination.open("xb") as target:
                shutil.copyfileobj(source, target, BLOCK)
        require(sha256(destination) == original[destination.name], f"Restored root checksum mismatch {destination}")
    print("Verified all 18 references. Five root PNGs are present and untracked.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("verify", help="validate manifests and all chunks without extracting")
    restore_parser = commands.add_parser("restore", help="reconstruct and extract into a new directory")
    restore_parser.add_argument("output", type=Path, nargs="?",
                                default=REPO.parent / "GGJavaEZ-handoff-restore")
    reference_parser = commands.add_parser("references", help="restore the five untracked root PNGs")
    reference_parser.add_argument("restored", type=Path, nargs="?",
                                  help="Read from a restored handoff instead of the committed evidence")
    args = parser.parse_args()
    try:
        if args.command == "verify":
            inventory = handoff_inventory()
            print(f"Verified committed manifests for {len(inventory):,} files", flush=True)
            verify_chunks(archive_parts())
        elif args.command == "restore":
            restore(args.output)
        else:
            restore_references(args.restored)
    except (ValueError, KeyError, OSError, tarfile.TarError, subprocess.CalledProcessError) as error:
        print(f"GGJavaEZ handoff failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
