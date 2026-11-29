# GGJavaEZ Complete Migration Payload

The November 2026 workspace handoff accompanies the application on canonical `main`. It preserves all 18 references, including the five untracked root PNGs, 44,031 image locations, 138 video locations, QA and performance evidence, 92 heap snapshots, historical captures and the offline IDE-shell Git bundle. It also contains the original manifests and the next-machine blocker prompt. Individual screenshots and reference images are browsable under [evidence](../evidence/README.md).

The original 13,415,656,157-byte gzip archive is split into 13 deterministic Git LFS chunks. Chunks 000 through 011 are 1,024 MiB each. Chunk 012 contains the remaining bytes. The archive and its extracted files can be restored without access to the old computer once GitHub has accepted and served every LFS object. See the [cleanup receipt](SAFE-TO-CLEAN-OLD-COMPUTER.md) for the verified upload status.

The combined archive SHA-256 is `039c1417cce0b2639c7e87d695f54bbcb8eb0e11695a76e994025a5a5fb582ad`. Matching it proves byte-for-byte preservation of the original archive. The restore command also checks every extracted file against the original committed manifests.

Follow the [new-computer instructions](NEW-COMPUTER.md). The restore command requires Python 3.9 or later and creates a new output directory outside the checkout. Allow roughly 48 GB for a checkout with all LFS evidence and caches, plus 43 GB for the reconstructed archive and extracted tree. The verification command streams the chunks and can run without the extra restore space.

[Archive parts and hashes](manifest/ARCHIVE.txt) · [Inventory](manifest/INVENTORY-SUMMARY.json) · [Evidence scope](manifest/DISCOVERY-SCOPE.txt)
