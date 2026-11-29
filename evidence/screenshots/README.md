# Browsable screenshot corpus

Git LFS stores 29,102 canonical image files representing 44,031 original screenshot and image locations. The 14,929 duplicate locations point to an existing file only when the SHA-256 matches. Byte-distinct images remain separate, including historical, failed, and intermediate states.

Find a screenshot by original filename, original path, phase, or hash in [ALL-LOCATIONS.csv](manifests/ALL-LOCATIONS.csv). The `canonical_evidence_path` column gives its repository path. `archive_member` identifies a source within a recorded archive when applicable. Files are grouped under `files/<phase>/<sha-prefix>/`. The [canonical list](manifests/CANONICAL.csv) supplies one row per unique image.

Run `git lfs pull` to hydrate the image bytes, then run `python3 evidence/scripts/corpus.py verify` from the repository root for full hash and provenance verification. The [verification manifest](manifests/VERIFICATION.json) records totals for every phase and the verified image count.

The [complete handoff](../../handoff/README.md) preserves the original evidence and related files. See the [missing record](manifests/REFERENCED-BUT-MISSING.txt) and [documentation reference mappings](manifests/DOCUMENTATION-REFERENCES.csv) for the original unresolved and ambiguous links.
