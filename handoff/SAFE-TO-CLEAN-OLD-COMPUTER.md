# NOT SAFE TO CLEAN

The earlier archive-only recovery passed on [the preserved reference-convergence checkpoint](https://github.com/EthanChenHyland/GGJavaEZ/blob/46d4f7de12f2dcf643a9760627dfc624cb0e2d0d/handoff/SAFE-TO-CLEAN-OLD-COMPUTER.md). The main-branch consolidation adds individual screenshots and references. Keep the old computer's files until a fresh clone of `main` downloads and verifies the complete corpus and passes product sanity checks.

| Verification | Result |
| --- | --- |
| Original, local rebuild, and fresh-clone rebuild SHA-256 | `039c1417cce0b2639c7e87d695f54bbcb8eb0e11695a76e994025a5a5fb582ad` in all three cases |
| Git LFS downloads | 13 objects, 13,415,656,157 bytes |
| Extracted checksums | All 84,322 file entries verified against the committed handoff manifests |
| Visual evidence | 44,031 image locations and 138 video locations, including the Pass 4 motion video and Pass 5 dense capture |
| QA, performance and memory | 4,020 QA files, 2,361 performance files, and 208 memory files including all 92 heap snapshots |
| Historical IDE-shell branch | Offline Git bundle restored and verified |
| Root references | Five PNGs restored and remained untracked. All 18 reference hashes passed |
| Product sanity | Application and reference typechecks, lint, and production build passed |
| Scope | Historical archive-only proof on `reference-convergence` |

The results above describe the historical proof. The originals on the old computer were preserved. Cleanup readiness is separate from the engineering verdict, which remains **NOT READY**.
