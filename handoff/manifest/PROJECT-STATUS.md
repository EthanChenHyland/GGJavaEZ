# GGJavaEZ checkpoint and project status

**Candidate verdict — NOT READY.** The published handoff checkpoint is `33871928e070b79ba5484238eef52c34d0095e66` on `reference-convergence`. `main` and `origin/main` remain at `cd4bd85d4f1221b2cecb6babdd6227ccfe058e24`.

| Stage | Preserved record |
| --- | --- |
| Spatial 2.0 hardened baseline | Retained-scene runtime evidence and replay history informed the rebuild. The published `kiro-runtime-audit` branch records scale and correctness hardening. |
| Reference-exact rebuild | Source-bound runtime scenes, fixtures, reference captures, diffs and review materials. |
| Phase 5 and 5.5 | Historical rollout and qualification with dense, responsive, control and lifecycle evidence. |
| Pass 1 composition | Hero framing and grounded composition, with recursive stack depth. |
| Pass 2 hierarchy | Stronger causal connectors, readable face values, source hierarchy and Inspector priority. |
| Pass 3 rendering | Shared acrylic materials, studio lighting, floor contact and reflection. |
| Pass 4 interaction | Focus, semantic zoom, return/write cues, forensics and motion. |
| Pass 5 scale | Dense Home and CLOSE, responsive layouts and truthful array windows. |
| Pass 6 performance and lifecycle | Fixed native timing/retention, recorder compatibility on JDK 17 and 26, and lifecycle ownership fixes. |
| Pass 6.1 remediation | Native phase attribution, layout and Flow compaction, and retained-evidence parity. |
| Pass 6.2 final-blocker attempt | Event-range Flow lookup and immutable layout and scene catalogs. The largest generated case passed. The two smallest cases and Seek median remain red. |

| Fixed gate | Latest qualified value | Limit | Status |
| --- | ---: | ---: | --- |
| Seek p50 | 66.57 ms | ≤55 ms | FAIL |
| Seek p95 | 87.46 ms | ≤112 ms | PASS |
| Focus p95 | 117.28 ms | ≤125 ms | PASS |
| Home p95, full native suite | 155.21 ms | ≤152 ms | FAIL |
| 200-record presentation retention | 150.13% | ≤25% | FAIL |
| 5k-record presentation retention | 28.67% | ≤25% | FAIL |
| 20k-record presentation retention | 23.15% | ≤25% | PASS |
| Rich semantic retention | 353.87 MiB | ≤390 MiB | PASS |

The matched candidate repeat cleared Home at 126.67 ms p95. The formal full suite still passed 25 of 27 browser gates. The Pass 6.2 replay diagnostic matched across 200 cuts. The mixed lifecycle and graphics checks passed. Static and virtualized array connector-hover misses are pre-existing. See the tracked `docs/checkpoints/reference-convergence/PASS-6_2-FINAL-BLOCKERS.md` for the measurement boundaries and raw evidence paths.

The next computer should run **Claude Code as an independent performance/memory diagnostician** using the remaining blocker prompt. The final product audit stays closed while the fixed blockers remain.
