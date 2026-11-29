"""Materialize or verify the exact GGJavaEZ screenshot and reference inventory."""
import argparse
from collections import Counter
import csv
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import sys


REPO = Path(__file__).resolve().parents[2]
HANDOFF = REPO / "handoff" / "manifest"
EVIDENCE = REPO / "evidence"
SCREENSHOTS = EVIDENCE / "screenshots"
MANIFESTS = SCREENSHOTS / "manifests"
PHASES = (
    "historical", "phase5", "phase5_5", "reference-exact", "pass1", "pass2",
    "pass3", "pass4", "pass5", "pass6", "pass6_1", "pass6_2", "browser-tests", "other",
)
IMAGE_TYPES = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
DIGEST = re.compile(r"[a-f0-9]{64}")
CANONICAL_FIELDS = (
    "canonical_evidence_path", "sha256", "byte_size", "phase", "width",
    "height", "archive_relative_path",
)
COPY_BUFFER = 1024 * 1024


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha256(file):
    h = hashlib.sha256()
    with file.open("rb") as stream:
        for block in iter(lambda: stream.read(COPY_BUFFER), b""):
            h.update(block)
    return h.hexdigest()


def csv_rows(file):
    with file.open(newline="", encoding="utf-8") as stream:
        reader = csv.DictReader(stream)
        return list(reader.fieldnames or ()), list(reader)


def write_csv(file, fields, rows):
    with file.open("x", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def relative_file(name):
    path = PurePosixPath(name)
    require(path.parts and not path.is_absolute() and ".." not in path.parts
            and path.as_posix() == name and not any(c in name for c in "\\\r\n\0"),
            f"Unsafe relative path {name!r}")
    return path


def canonical_name(row):
    digest = row["sha256"]
    archived = relative_file(row["archive_relative_path"])
    require(DIGEST.fullmatch(digest), f"Invalid SHA-256 for {archived}")
    extension = archived.suffix.lower()
    require(extension in IMAGE_TYPES, f"Unsupported screenshot format for {archived}")
    phase = row["phase"]
    require(phase in PHASES, f"Unknown phase {phase}")
    title = re.sub(r"[^A-Za-z0-9._-]+", "-", archived.stem).strip(".-_")[:60] or "image"
    return f"evidence/screenshots/files/{phase}/{digest[:2]}/{title}--{digest}{extension}"


def make_inventory():
    fields, originals = csv_rows(HANDOFF / "SCREENSHOTS.csv")
    canonical = {}
    locations = []
    origins = set()
    for row in originals:
        archive_path = row["archive_relative_path"]
        relative_file(archive_path)
        digest = row["sha256"]
        require(DIGEST.fullmatch(digest) and int(row["byte_size"]) > 0, f"Invalid image row for {archive_path}")
        origin = row["original_absolute_path"], row["archive_member"]
        require(origin not in origins, f"Duplicate source location {origin}")
        origins.add(origin)
        if digest not in canonical:
            canonical[digest] = {
                "canonical_evidence_path": canonical_name(row),
                "sha256": digest, "byte_size": row["byte_size"], "phase": row["phase"],
                "width": row["width"], "height": row["height"], "archive_relative_path": archive_path,
            }
        entry = canonical[digest]
        require(entry["byte_size"] == row["byte_size"], f"SHA group disagrees on size for {archive_path}")
        locations.append({"canonical_evidence_path": entry["canonical_evidence_path"], **row})

    reference_fields, old_references = csv_rows(HANDOFF / "REFERENCES.csv")
    references = []
    for row in old_references:
        archive_path = relative_file(row["archive_relative_path"])
        require(archive_path.parts[0] == "references" and archive_path.suffix.lower() == ".png",
                f"Invalid reference archive path {archive_path}")
        root_copy = row["category"] == "UNTRACKED_REFERENCE"
        references.append({
            "canonical_evidence_path": f"evidence/references/{archive_path.name}",
            "expected_root_path": row["original_repo_relative_path"] if root_copy else "",
            "role": "root convenience reference" if root_copy else "tracked design reference",
            **row,
        })

    checksum_rows = dict(
        reversed(line.split("  ", 1))
        for line in (HANDOFF / "REFERENCE-CHECKOUT-SHA256.txt").read_text(encoding="utf-8").splitlines()
        if line
    )
    require(len(references) == 18 and len(checksum_rows) == 18
            and {row["original_repo_relative_path"]: row["sha256"] for row in references} == checksum_rows,
            "Reference inventory differs from the published 18-image checksums")
    require(sum(bool(row["expected_root_path"]) for row in references) == 5,
            "Expected five untracked root references")
    return (
        ("canonical_evidence_path", *fields), locations, list(canonical.values()),
        ("canonical_evidence_path", "expected_root_path", "role", *reference_fields), references,
    )


def corpus_files(locations, canonical, references):
    files = [*canonical, *references]
    aliases = Counter(row["phase"] for row in locations)
    phases = Counter(row["phase"] for row in canonical)
    total = sum(int(row["byte_size"]) for row in canonical)
    all_bytes = sum(int(row["byte_size"]) for row in locations)
    summary = json.loads((HANDOFF / "INVENTORY-SUMMARY.json").read_text(encoding="utf-8"))
    measured = {
        "confirmed_visual_rows": len(locations), "unique_image_hashes": len(canonical),
        "image_exact_duplicates": len(locations) - len(canonical), "image_logical_bytes": all_bytes,
        "unique_image_bytes": total, "authoritative_references": len(references),
    }
    require(all(summary.get(key) == value for key, value in measured.items()),
            "Recalculated screenshot counts or sizes differ from the verified handoff")
    paths = {row["canonical_evidence_path"] for row in files}
    require(len(paths) == len(files), "Evidence destination collision")
    return files, {
        "expected_unique_screenshot_count": summary["unique_image_hashes"],
        "original_screenshot_locations": len(locations), "canonical_screenshot_count": len(canonical),
        "exact_duplicate_locations": len(locations) - len(canonical),
        "screenshot_logical_source_bytes": all_bytes, "screenshot_lfs_payload_bytes": total,
        "reference_paths": len(references),
        "reference_unique_digests": len({row["sha256"] for row in references}),
        "image_lfs_unique_objects": len({row["sha256"] for row in files}),
        "original_locations_by_phase": {phase: aliases[phase] for phase in PHASES},
        "canonical_screenshots_by_phase": {phase: phases[phase] for phase in PHASES},
    }


def materialize(source):
    source = source.expanduser().resolve(strict=True)
    require(not source.is_relative_to(REPO), "Use the verified handoff restored outside the source tree")
    for name in ("SCREENSHOTS.csv", "REFERENCES.csv", "INVENTORY-SUMMARY.json"):
        require(sha256(source / "manifests" / name) == sha256(HANDOFF / name), f"Restored manifest mismatch for {name}")
    fields, locations, canonical, reference_fields, references = make_inventory()
    all_files, _ = corpus_files(locations, canonical, references)
    archived = {}
    for row in (*locations, *references):
        name = row["archive_relative_path"]
        mark = row["sha256"], int(row["byte_size"])
        require(archived.setdefault(name, mark) == mark, f"Archived location has conflicting hashes or sizes {name}")
    for name, (digest, size) in archived.items():
        file = source / relative_file(name)
        require(file.is_file() and file.resolve() == file and file.stat().st_size == size and sha256(file) == digest,
                f"Source file hash or size mismatch {name}")
    for row in all_files:
        origin = source / relative_file(row["archive_relative_path"])
        target = REPO / relative_file(row["canonical_evidence_path"])
        target.parent.mkdir(parents=True, exist_ok=True)
        with origin.open("rb") as input_, target.open("xb") as output:
            shutil.copyfileobj(input_, output, COPY_BUFFER)
    MANIFESTS.mkdir(parents=True, exist_ok=True)
    write_csv(MANIFESTS / "ALL-LOCATIONS.csv", fields, locations)
    write_csv(MANIFESTS / "CANONICAL.csv", CANONICAL_FIELDS, canonical)
    write_csv(EVIDENCE / "references" / "REFERENCES.csv", reference_fields, references)
    for name in ("REFERENCED-BUT-MISSING.txt", "DOCUMENTATION-REFERENCES.csv"):
        with (HANDOFF / name).open("rb") as input_, (MANIFESTS / name).open("xb") as output:
            shutil.copyfileobj(input_, output, COPY_BUFFER)
    return verify()


def verify():
    fields, locations, canonical, reference_fields, references = make_inventory()
    declared = (
        (MANIFESTS / "ALL-LOCATIONS.csv", fields, locations),
        (MANIFESTS / "CANONICAL.csv", CANONICAL_FIELDS, canonical),
        (EVIDENCE / "references" / "REFERENCES.csv", reference_fields, references),
    )
    for path, headers, rows in declared:
        actual_fields, actual_rows = csv_rows(path)
        require(tuple(actual_fields) == tuple(headers) and actual_rows == rows,
                f"Provenance reconciliation failed in {path.name}")
    for name in ("REFERENCED-BUT-MISSING.txt", "DOCUMENTATION-REFERENCES.csv"):
        require(sha256(HANDOFF / name) == sha256(MANIFESTS / name), f"Preserved reference-record mismatch in {name}")
    files, result = corpus_files(locations, canonical, references)
    actual = {
        file.relative_to(REPO).as_posix() for file in (SCREENSHOTS / "files").rglob("*")
        if file.is_file() or file.is_symlink()
    }
    expected = {row["canonical_evidence_path"] for row in canonical}
    mismatches, missing = [], []
    matches = {"screenshots": 0, "references": 0}
    for row in files:
        name = row["canonical_evidence_path"]
        file = REPO / relative_file(name)
        if not file.is_file():
            missing.append(name)
        elif file.resolve() != file or file.stat().st_size != int(row["byte_size"]) or sha256(file) != row["sha256"]:
            mismatches.append(name)
        else:
            group = "screenshots" if name in expected else "references"
            matches[group] += 1
    extra_references = {
        file.relative_to(REPO).as_posix() for file in (EVIDENCE / "references").iterdir()
        if (file.is_file() or file.is_symlink()) and file.name != "REFERENCES.csv"
    } - {row["canonical_evidence_path"] for row in references}
    unexplained = sorted((actual - expected) | extra_references)
    result.update({
        "actual_unique_screenshot_file_count": len(actual),
        "matched_screenshot_hashes": matches["screenshots"],
        "matched_reference_hashes": matches["references"],
        "mismatched_files": mismatches, "missing_files": missing,
        "unexplained_records": unexplained,
    })
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("verify")
    materialize_args = sub.add_parser("materialize")
    materialize_args.add_argument("source", type=Path)
    args = parser.parse_args()
    try:
        result = materialize(args.source) if args.command == "materialize" else verify()
        print(json.dumps(result, indent=2))
        if any(result[key] for key in ("mismatched_files", "missing_files", "unexplained_records")):
            return 1
    except (OSError, ValueError, KeyError) as error:
        print(f"Evidence verification failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
