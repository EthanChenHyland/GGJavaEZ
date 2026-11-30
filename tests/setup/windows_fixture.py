"""Build a small native setup fixture using real references and recovery code."""
import csv
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import shutil
import sys
import tarfile

sys.dont_write_bytecode = True
source, target, screenshot = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]


def write(name, text):
    path = target / name
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as stream:
        stream.write(text)


def copy(name, to=None):
    path = target / (to or name)
    path.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source / name, path)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


for name in (
    "bootstrap-windows.ps1", "SETUP-GGJAVAEZ-WINDOWS.cmd", "server/jdk.mjs",
    "evidence/scripts/corpus.py", "handoff/manifest/REFERENCES.csv",
    "handoff/manifest/REFERENCE-CHECKOUT-SHA256.txt",
):
    copy(name)
copy("handoff/scripts/handoff.py", "handoff/scripts/handoff_actual.py")
write(".gitignore", "node_modules/\n__pycache__/\n")
write(".gitattributes", "* -text\n")

corpus = load("corpus", target / "evidence/scripts/corpus.py")
with (source / "handoff/manifest/SCREENSHOTS.csv").open(newline="", encoding="utf-8") as stream:
    rows = csv.DictReader(stream)
    row = next(item for item in rows if corpus.canonical_name(item) == screenshot.replace("\\", "/"))
    corpus.write_csv(target / "handoff/manifest/SCREENSHOTS.csv", rows.fieldnames, [row])
fields, locations, canonical, reference_fields, references = corpus.make_inventory()
copy(canonical[0]["canonical_evidence_path"])
for ref in references:
    copy(ref["canonical_evidence_path"])
    if not ref["expected_root_path"]:
        copy(ref["original_repo_relative_path"])
(target / "evidence/screenshots/manifests").mkdir()
corpus.write_csv(target / "evidence/screenshots/manifests/ALL-LOCATIONS.csv", fields, locations)
corpus.write_csv(target / "evidence/screenshots/manifests/CANONICAL.csv", corpus.CANONICAL_FIELDS, canonical)
corpus.write_csv(target / "evidence/references/REFERENCES.csv", reference_fields, references)
for name in ("REFERENCED-BUT-MISSING.txt", "DOCUMENTATION-REFERENCES.csv"):
    write(f"evidence/screenshots/manifests/{name}", "Setup fixture\n")
    write(f"handoff/manifest/{name}", "Setup fixture\n")
write("handoff/manifest/INVENTORY-SUMMARY.json", json.dumps({
    "confirmed_visual_rows": 1, "unique_image_hashes": 1, "image_exact_duplicates": 0,
    "image_logical_bytes": int(row["byte_size"]), "unique_image_bytes": int(row["byte_size"]),
    "authoritative_references": 18,
}))

payload = bytes(range(256)) * 16
long_path = "/".join(["history"] + ["long-path-" + "a" * 109] * 2 + ["evidence-" + "b" * 72 + ".txt"])
members = {"history/Aux.java": payload, long_path: b"long Windows path\n"}
inventory = {name: (len(data), digest(data)) for name, data in members.items()}
inventory["history/Aux-hardlink.java"] = inventory["history/Aux.java"]
buffer = io.BytesIO()
with tarfile.open(fileobj=buffer, mode="w:gz") as archive:
    for name, data in members.items():
        info = tarfile.TarInfo(f"GGJavaEZ-handoff/{name}")
        info.size = len(data)
        archive.addfile(info, io.BytesIO(data))
    link = tarfile.TarInfo("GGJavaEZ-handoff/history/Aux-hardlink.java")
    link.type = tarfile.LNKTYPE
    link.linkname = "GGJavaEZ-handoff/history/Aux.java"
    archive.addfile(link)
data = buffer.getvalue()
part_bytes = (len(data) + 12) // 13
parts = [data[i:i + part_bytes] for i in range(0, len(data), part_bytes)]
assert len(parts) == 13
filename = "GGJavaEZ-handoff.tar.gz"
rows = [
    ("format", "ggjavaez-handoff-v1"), ("archive_filename", filename),
    ("archive_size", len(data)), ("archive_sha256", digest(data)),
    ("archive_root", "GGJavaEZ-handoff"), ("chunk_size", part_bytes), ("chunk_count", 13),
]
(target / "handoff/archive").mkdir()
for index, part in enumerate(parts):
    part_name = f"{filename}.part-{index:03d}"
    (target / "handoff/archive" / part_name).write_bytes(part)
    rows.append(("chunk", part_name, len(part), digest(part)))
write("handoff/manifest/ARCHIVE.txt", "".join("\t".join(map(str, row)) + "\n" for row in rows))
write("handoff/scripts/handoff.py", (
    "import handoff_actual as tool\n"
    f"tool.ARCHIVE_SIZE = {len(data)}\n"
    f"tool.ARCHIVE_SHA = {digest(data)!r}\n"
    f"tool.PART_SIZE = {part_bytes}\n"
    "tool.PART_COUNT = 13\n"
    f"tool.handoff_inventory = lambda: {inventory!r}\n"
    "raise SystemExit(tool.main())\n"
))
write("fixture-verify-restore.py", (
    "from pathlib import Path\n"
    "import hashlib, sys\n"
    "sys.path.insert(0, 'handoff/scripts')\n"
    "from handoff_actual import extraction_path\n"
    "root = extraction_path(Path(sys.argv[1]).resolve()) / 'GGJavaEZ-handoff'\n"
    f"expected = {inventory!r}\n"
    "for name, (size, digest) in expected.items():\n"
    "    content = (root / name).read_bytes()\n"
    "    assert len(content) == size and hashlib.sha256(content).hexdigest() == digest, name\n"
    "assert (root / 'history/Aux.java').samefile(root / 'history/Aux-hardlink.java')\n"
    "print('Restored extended-length files and the Aux.java hard link match the fixture bytes.')\n"
))
package = {
    "name": "ggjavaez-setup-fixture", "version": "1.0.0", "private": True,
    "type": "module",
    "scripts": {task: "node --version" for task in ("typecheck", "typecheck:reference", "lint", "build")},
}
write("package.json", json.dumps(package))
write("package-lock.json", json.dumps({
    "name": package["name"], "version": package["version"], "lockfileVersion": 3,
    "requires": True, "packages": {"": {"name": package["name"], "version": package["version"]}},
}))
write("README.md", "Native Windows setup fixture\n")
