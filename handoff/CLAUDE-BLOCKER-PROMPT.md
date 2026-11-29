# GGJavaEZ independent blocker diagnosis

Work from `main`, the canonical GGJavaEZ branch. The preserved measurement checkpoint is `33871928e070b79ba5484238eef52c34d0095e66`. Start by reading `docs/checkpoints/reference-convergence/PASS-6_2-FINAL-BLOCKERS.md` and the preceding Pass 6 and 6.1 reports. Inspect the images under `evidence/screenshots/` and `evidence/references/`. Use the complete archive under `handoff/archive/` and its manifests for original raw reports, phase marks and V8 snapshots.

Independently diagnose four outstanding results: Seek p50 66.57 ms versus 55 ms, Home full-suite p95 155.21 ms versus 152 ms, and the 200- and 5,000-record presentation ratios of 150.13% and 28.67% versus 25%. The Home action repeat cleared p95 at 126.67 ms, which leaves full-suite repeatability open.

Separate application CPU from the native delivery and two-frame completion boundary. Reconcile the exact fixed harness, matched action repeat, real-prefix replay, and isolated V8 no-construction/construct-and-release controls. Preserve application semantics and the recorded visual output. The 20k generated ratio passed at 23.15%, rich semantic retention passed at 353.87 MiB, and Seek and Focus p95 passed. Reproduce the environment and preserve the original gates, sample counts, and retention denominator.

Return the independent diagnosis and strongest evidence before widening implementation scope. The candidate is **NOT READY**. Keep the final product audit and any merge closed while blockers remain.
