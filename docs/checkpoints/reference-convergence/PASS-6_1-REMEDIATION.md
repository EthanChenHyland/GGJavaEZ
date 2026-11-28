# Pass 6.1 native latency and presentation retention

**Candidate verdict — NOT READY.** The final fixed seek median and all three generated presentation ratios exceed budget.

The starting point is published Pass 6 at `5ac6175cce0100d076516684cdd1b7ff25be50a7`. Qualification uses the Apple M1 Pro host, Node 24.22.1, headless Chrome 158.0.8127.37 at DPR 1, and the workspace's Temurin 26 toolchain. The fixed native gate and generated-memory gate retain their workloads, sample counts, measurement boundaries, and limits.

## Native action phases

The fixed latency clock starts before filling the real timeline range or clicking the accessible Focus or Home control. It ends after the expected DOM cursor or camera mode is visible and two browser animation frames have elapsed. The `ready()` call that waits for settled camera, glyphs and post-processing is outside the command clock. The fresh runs replay the protected Topology source, produce 7,492 raw JVM records and 9,852 normalized Events, and exercise 100 permuted seeks and 50 distinct captured array cells.

A separate marked production-mode build drove eight real range seeks and six distinct cell Focus and Home pairs against an actual retained Topology recording. Timer spans inside a larger phase are inclusive. Chromium's DOM mutation and animation-frame markers are independent of the Playwright process clock. Marked runs add profiling overhead and are diagnostic. [Baseline action spans](../../../test-results/reference-pass61/diagnostics/baseline-retake/summary.json) · [Chromium boundary marks](../../../test-results/reference-pass61/diagnostics/baseline-retake/browser-boundaries.json)

| Browser-observed phase, ms p50 / p95 | Seek, n=8 | Focus, n=6 | Home, n=6 |
| --- | ---: | ---: | ---: |
| Pre-command probe to DOM input or click | 4.15 / 24.42 | 32.80 / 32.96 | 32.64 / 37.60 |
| DOM input to matching UI commit | 19.98 / 33.28 | 15.63 / 20.02 | 37.27 / 43.32 |
| Timeline store dispatch | 0.10 / 0.10 | — | — |
| Semantic history lookup | 1.10 / 3.70 | — | — |
| Scene projection | 2.30 / 2.80 | — | — |
| Presentation plan, including topology and routing | 13.90 / 23.70 | 6.10 / 7.20 | 9.80 / 11.30 |
| Complete Flow prefix evaluation | 6.90 / 13.60 | <0.10 / <0.10 | <0.10 / <0.10 |
| Curve routing, summed per action | 0.30 / 12.00 | 2.70 / 3.10 | 6.80 / 8.20 |
| Camera fitting, including safe-area checks | — | 0.70 / 1.40 | 15.00 / 19.80 |
| Render submission, summed across frames in the window | 9.90 / 71.10 | 13.60 / 22.40 | 12.30 / 14.90 |
| Playwright UI commit through composition boundary | 31.04 / 38.83 | 27.91 / 32.10 | 29.24 / 31.90 |
| Additional time from the composition boundary to ready | 214.91 / 231.45 | 882.61 / 900.48 | 913.97 / 919.60 |

- **Seek** applies one store action and reconstructs the semantic prefix once in the measured window. The largest marked application cost is resolving and accounting for Flow endpoints before the new plan reaches the renderer. Runtime materialization and current SceneModel work contribute additional time. Arbitrary seeks still commit a correct prefix with a short local settle and no full event choreography.
- **Focus** prepares the newly admitted physical cell, direct context, routes and text. The measured Focus solver itself accounts for a small share of the input-to-commit interval. The approximately 33 ms before click delivery includes the native locator/pointer path. The first two browser animation-frame callbacks add another frame-scheduling floor. Collision-aware travel continues for about 0.9 s after the gate ends.
- **Home** performs the semantic foreground and invocation fit, then refines projected heading clearance. Rebuilding the cut and its exterior connectors contributes additional work before the committed composition. The input capture retains the selected subject and uses the native Home command. The long arrival and stable zoom cut happen after the latency gate.

The final marked build exercised the same targets over the same retained session. Median Seek planning fell from 13.90 to 11.50 ms and input-to-DOM commit from 19.98 to 17.82 ms. Median Focus plan work rose from 6.10 to 10.20 ms as complete Flow topology accounted for the streaming cut (1.30 → 5.70 ms). Median Focus fit stayed at 0.70 ms. Median Home fitting fell from 15.00 to 13.60 ms and curve routing from 6.80 to 6.20 ms. Its complete plan still rose from 9.80 to 13.30 ms as Flow topology gained work. The additional wait for a fully settled view remained about 216 ms for seek, 899 ms for Focus and 914 ms for Home. These are separate response and settlement boundaries. [Final action spans](../../../test-results/reference-pass61/diagnostics/candidate-final/summary.json) · [Final Chromium marks](../../../test-results/reference-pass61/diagnostics/candidate-final/browser-boundaries.json)

Two stock runs at the same Pass 6 asset hashes and Chrome patch measured seek p95 at 118.71 and 99.55 ms, Focus p95 at 237.58 and 137.74 ms, and Home p95 at 273.94 and 142.14 ms. The runs establish a large tail swing with identical product source. The first five repeated actions and the remaining samples are preserved separately in the summaries. The slower published Focus and Home tails show up primarily before the command RPC returns. The relative contributions of host scheduling, garbage collection and application work remain unresolved. [Published release gate](PASS-6-PERFORMANCE.md) · [Matched Pass 6 run and phase statistics](../../../test-results/reference-pass61/baseline/summary.json)

## Presentation ownership

The unchanged memory gate holds the raw records, NDJSON and manifest before the semantic baseline. It then measures the normalized history, semantic checkpoints, state and execution graph. The presentation checkpoint keeps the layout, projector, scene, Flow catalog, router and one simultaneous plan per zoom level. Forced-GC `heapUsed` is process-wide. The gate keeps that definition, records the three thresholds independently, and measures the larger rich-semantic graph separately.

| Product | Owner, key and lifetime | Reuse, eviction and expected bound |
| --- | --- | --- |
| Accepted presentation witnesses, slot and binding evidence | Recording-owned projector and FlowCatalog, exact accepted document, event ID and normalized ordinal | Reuse the accepted lookup between consumers. O(accepted Events plus observed slot/binding histories) through the recording. Retire on recording replacement. Histories can be recomputed from the accepted Events. |
| Layout anchors, placements, memberships and collision reservations | Recording-owned layout engine, keyed by runtime identity and captured placement event | One canonical placement per body and admitted static cell, with recorded ownership and membership revisions. Snapshots share stable anchors. Single ownership/descriptor witnesses now use frozen native arrays and promote to persistent append on the second witness. |
| Scene entity projection, rows and labels | Projector owns one current immutable projection per runtime identity and its runtime leaf, anchor, evidence and dependencies | Preserve untouched identity through incremental updates. Prune absent identities on rewind. Current owners and bounded transitions use those rows. Camera retains at most its last Home scene identity and pose. |
| Recorded Flow endpoint resolution | One current cursor, document and accepted length in FlowCatalog. A synchronous iterator owns the cut it is consuming. | Keep opaque endpoint IDs and packed kind tags with one entry per resolved edge. Replace on prefix change. Only explicit public snapshots hold the full immutable Flow list. Plans stream the accepted prefix and generate display text for return captions. |
| Admission, clusters, reference dispositions and glyph input | One current presentation cut, with exact entity/connector IDs per residual or accounting category | Recompute from the scene and layout. The gate deliberately retains three independent level cuts. Cluster reservations are tied to layout placement by a WeakMap. |
| Router points and clearance faces | Two ordered geometry contexts, up to 256 exact endpoint routes in each | Reuse immutable paths across equivalent virtual-cell face groups. Match the source and destination to the same represented-face group. LRU eviction, with no runtime state or graph ownership. |
| Array/collection windows and displayed code/value text | Current plan and the recording compiler's last window per visited array identity, plus the currently mounted renderer/Inspector | Opening another window on one array replaces its prior current window. No collection of all visited windows for one large array. Collection previews, glyph transforms and terminal excerpts remain bounded by existing admission rules. Exact captured data remains in the semantic recording. |
| Renderer batches, picking and post-processing | Current canvas and renderer context | Current draw/geometry owners and bounded visual-transition work. Context recovery continues to retire the lost context bindings. |

The unchanged baseline reproduced 176.51%, 45.47% and 38.73%. At 20,000 records the baseline measured 5.62 MB layout, 5.15 MB projector index, 5.16 MB SceneModel, 0.60 MB Flow index, and 5.03 MB in the three plans and resolved Flow data. The final-plan stage includes both independent visual cuts and reusable Flow work. Releasing the complete duplicate DTO list and its one-element evidence arrays is the largest reduction. The layout's repeated singleton vector wrappers are the second measured reduction.

A separate 200-record heap snapshot run grew the V8 `code` category by 1,017,120 bytes between catalog indexing and the first three plans. The largest named stream was `planPresentation` at 138,496 bytes. Bytecode, feedback vectors and JIT metadata were also substantial. That same snapshot diff grew object, array and boxed-number categories by a combined 339,184 bytes. The snapshots perturb the measured heap and support attribution only. They establish that this small fixture's first-use delta includes compiler/runtime metadata as well as reachable plans and geometry. The 25% gate still applies without adjustment. [Heap categories](../../../test-results/reference-pass61/diagnostics/heap200/catalog-to-plans.txt) · [Unchanged baseline bytes](../../../test-results/reference-pass61/baseline/node/modern-world-performance.json)

## Candidate measurements

The final full native gate completed all ten stages with zero browser errors or stage failures. It passed 26 of 27 rows. The closest stock comparison is the identical-asset Pass 6 repeat on the same Chrome patch and machine. The first Pass 6.1 candidate completed a separate full run at 25 of 27, with seek at 66.98 / 100.55 ms p50 / p95, Focus at 149.89 ms p95 and Home at 145.12 ms p95. Both final action series passed the Focus and Home limits. [First candidate gate](../../../test-results/reference-pass61/qualification/browser/browser-world-performance.json)

| Native action | Published Pass 6 p50 / p95 / max, ms | Pass 6 repeat p50 / p95 / max, ms | Final p50 / p95 / max, ms | Fixed budget p50 / p95, ms |
| --- | ---: | ---: | ---: | --- |
| Seek, 100 samples per run | 74.18 / 118.71 / 169.22 | 66.75 / 99.55 / 185.36 | 66.02 / 83.20 / 169.43 | ≤55 FAIL / ≤112 PASS |
| Focus, 50 samples per run | 117.25 / 237.58 / 333.76 | 100.34 / 137.74 / 201.16 | 100.34 / 118.27 / 133.51 | — / ≤125 PASS |
| Home, 50 samples per run | 142.49 / 273.94 / 276.48 | 113.99 / 142.14 / 149.30 | 114.19 / 115.72 / 116.04 | — / ≤152 PASS |

| Native/browser metric | Published Pass 6 | Pass 6.1 | Budget | Status |
| --- | ---: | ---: | ---: | --- |
| Seek first-composition p95 | 38.79 ms | 36.82 ms | — | Informational |
| Focus first-composition p95 | 49.28 ms | 35.20 ms | — | Informational |
| Home first-composition p95 | 42.94 ms | 36.18 ms | — | Informational |
| Cold restore, five-context median | 3,545.49 ms | 3,465.75 ms | ≤5,300 ms | PASS |
| Worst of five active-orbit p95s | 17.8 ms | 18.2 ms | ≤33.3 ms | PASS |
| Active orbit maximum submit calls / worst CPU p95 | 71 / 2.5 ms | 71 / 1.7 ms | ≤250 / ≤6 ms | PASS |
| Fixed single-document orbit post-GC drift | +0.43% | +2.43% | ≤5% | PASS |

An action-only repetition on the final built candidate kept the 100 / 50 / 50 samples, fresh recording, cold-context sequence, native input and completion condition. Seek was **66.07 / 84.67 / 151.63 ms** p50 / p95 / max. Focus was **100.47 / 117.28 / 117.68 ms** and Home was **114.30 / 115.53 / 116.01 ms**. Focus and Home passed their limits in this repetition. Seek median still exceeded 55 ms. The first five seek samples included the 151.63 ms max, while the remaining samples had 84.67 ms p95. First-composition p95s were 37.16, 34.95 and 36.40 ms. Use the full run for final gate status. [Action-only repeat](../../../test-results/reference-pass61/diagnostics/action-repeat/summary.json)

Orbit interval p95s at 1728×1117, 1440×900, 1280×800, 760×900 and 1440×650 were 17.2, 18.1, 17.7, 17.0 and 18.2 ms. Median was 16.7 ms at each size. The largest single frame gap was 707.6 ms. The fixed soak recorded 3,630 submissions and essentially zero median interval drift against a 10% budget. [Final native receipt](../../../test-results/reference-pass61/qualification/final/browser/browser-world-performance.json) · [Final timing distributions](../../../test-results/reference-pass61/qualification/final/browser/summary.json)

| Raw target | Published Pass 6 | Same-pass baseline | Final semantic / presentation bytes | Final ratio | Budget | Status |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 200 | 173.90% | 176.51% | 940,568 / 1,543,472 | 164.10% | ≤25% | FAIL |
| 5,000 | 45.46% | 45.47% | 12,435,192 / 4,518,328 | 36.34% | ≤25% | FAIL |
| 20,000 | 38.72% | 38.73% | 55,742,584 / 16,887,496 | 30.30% | ≤25% | FAIL |

The largest workload's presentation delta fell by 4,658,176 bytes against the fresh baseline. Its layout stage fell by about 0.94 MB and the three plans plus resolved Flow work by about 3.66 MB. Semantic graph and history code are byte-identical to Pass 6. Independent forced-GC deltas can vary slightly. The unchanged single LINE event scaling probe passed at 1.13× for 20,000 versus 1,000 actual objects. [Final generated-memory evidence](../../../test-results/reference-pass61/qualification/final/node/modern-world-performance.json)

## Visual and graphics evidence

All six real-JVM visual cases passed on the initial and final candidate. At the Person write, the selected object keeps the captured `age: 0 → 18`, a readable information face, and visible side and top depth in Focus. The Series return reaches its proved consuming write. The indexed array write returns to the same cell and anchor after backward and forward seeks. The exception captures preserve the throw and unwind site in History and the recorded terminal failure at the live head. Dense Home retains the representative heap relationship. Dense CLOSE keeps the same detail admission and the existing peripheral clipping. [Exact captures and receipts](../../../test-results/reference-pass61/qualification/final/visual/playwright/)

The four matched GPU cuts use the same recorded fixtures and settled poses as Pass 6. Each row below reports Interactive / Cinematic. It samples 39 resolved timer queries per candidate tier after settling. Draws, triangles, connector counts and structural label counts agree with the Pass 6 cuts. The direct screenshot comparison covers 749,000 pixels of exposed World per cut, excluding the timeline and most shell chrome. At most 34 pixels per tier differ by more than two levels in any RGB channel. [GPU samples](../../../test-results/reference-pass61/qualification/final/visual/gpu.jsonl) · [Matched World pixels](../../../test-results/reference-pass61/qualification/final/visual/world-pixel-comparison.json)

| Matched cut | Draws before → after | GPU p95 before → after, ms | Budget | Status |
| --- | ---: | ---: | --- | --- |
| Domain Hero | 62 / 74 → 62 / 74 | 4.85 / 10.71 → 1.70 / 5.59 | — | Informational |
| Domain Focus | 66 / 76 → 66 / 76 | 3.11 / 12.78 → 3.04 / 10.45 | — | Informational |
| Dense Home | 62 / 78 → 62 / 78 | 3.64 / 11.97 → 1.69 / 4.96 | — | Informational |
| Dense CLOSE | 62 / 78 → 62 / 78 | 3.79 / 10.95 → 2.74 / 6.94 | — | Informational |

## Experiments and trade-offs

The first streamed Flow cut reduced retained memory. In the marked comparison, it also moved median Focus and Home presentation work from 6.1 and 9.8 ms to 9.8 and 15.1 ms. The final iterator binds the exact prefix once and reuses its endpoint data when re-entered. Focus met its native limit in both final series. The paired CPU phase still shows the cost of re-streaming the cut. The compact endpoint cache preserves small current-cut data while eliminating the strong full-list owner from normal planning. [First candidate spans](../../../test-results/reference-pass61/diagnostics/candidate1/actions.json)

The earlier slower camera-basis rewrite, numeric key parser and eager Three.js entry experiment remain excluded. The new Home work reuses one projection camera in a single fit and uses the same camera-space obstacle corner for projection and near depth. Routing reuses geometry across changes to virtual cell IDs while preserving exact represented-face membership and route ordering. The existing Focus pose, Home subject admission, shell layout, motion duration and renderer tiers carry forward.

Review uncovered a delayed-consumption failure in the initial iterator. Reading a previously requested cut could publish its scene after Inspector had already moved to a newer cursor. The entry point now owns scene publication, and the iterator keeps its own resolution while consuming. The return-only formatting request also has the same result before and after a public eager snapshot exists. Two focused regressions cover these cases. [Focused final rerun](../../../test-results/reference-pass61/qualification/final/flow-temporal.log)

## Semantic and bundle checks

| Metric | Published Pass 6 | Pass 6.1 | Budget | Status |
| --- | ---: | ---: | ---: | --- |
| Rich semantic retention, 190,031 normalized Events | 353.74 MiB | 353.76 MiB | ≤390 MiB | PASS |
| Production main entry gzip | 72,470 bytes | 72,472 bytes | ≤500,000 bytes | PASS |

The rich graph run retained 186 checkpoints within the 256-checkpoint cap. Its scope is independent of the three generated presentation ratios. The current static entry closure is 72,903 bytes gzip. Monaco and Cinematic remain separate chunks. Vite continues to report its large-chunk advisory. [Rich semantic probe](../../../test-results/reference-pass61/qualification/rich/performance.json) · [Final production artifact report](../../../test-results/reference-pass61/qualification/final/production-build.json)

## Correctness and lifecycle

Product source `af7d7d8133c6fb3c29cda63f972fc99f6b7d1651` passed application and reference typechecks, ESLint, and the production build. The source, presentation, golden and reference suite passed 1,993 checks with seven configured skips. The real-JVM acceptance corpus passed 191 checks with four manifest-declared expected failures on JDK 26, Maven and Gradle. The native suite uses the built QA assets for visual, graphics, and fixed performance checks. The cluster selection and camera-store probes for four additional navigation cases import Vite source URLs. The first production-asset attempt of those four probes stopped at the module fetch. The two array navigation checks passed in development. On the first development retake, a custom frontend port was rejected by the bridge’s same-origin policy. Both Focus orbit cases and the extra real debugger source-scroll check passed on the supported 5173 frontend. [Source suite](../../../test-results/reference-pass61/qualification/source.log) · [JVM acceptance](../../../test-results/reference-pass61/qualification/acceptance.log) · [First interaction run](../../../test-results/reference-pass61/qualification/interactions/run.log) · [Array dev retake](../../../test-results/reference-pass61/qualification/interactions/dev-retake/run.log) · [Focus and Debug retake](../../../test-results/reference-pass61/qualification/interactions/same-origin-retake/run.log) · [Seven final built graphics and navigation checks](../../../test-results/reference-pass61/qualification/final/targeted-browser/run.log)

The first candidate's short mixed soak reached 183.933 active seconds, five cycles and 16 distinct real JVM sessions. It recorded zero failed actions and zero browser errors. Post-GC heap moved from 26.39 MiB to 37.74 MiB with a 0.48 MiB increase from the last warmed cycle to the final equivalent cut. From cycle 2 the World held 30 geometries, 20 textures, 48 programs, 14 scene materials and eight composer targets. The short series primarily covers workload warmup. The earlier Pass 6 long soak supplies the longer post-warm comparison. [Short mixed receipt](../../../test-results/reference-pass61/qualification/lifecycle/mixed.log) · [Pass 6 long soak](PASS-6-SOAK.md)

The first candidate also completed 20 replacement Runs, 50 graphics tier round trips, and five real context restorations per tier in one document. Context restoration preserved the canvas, recording, cursor, selection and camera. Interactive recovered to 29 geometries, 18 textures, 43 programs, 14 scene materials and eight composer targets after the first reconstruction. Cinematic held 29, 26, 50, 14, and 11 respectively. [Replacement, quality and recovery receipt](../../../test-results/reference-pass61/qualification/lifecycle/control.log)

The final candidate repeated the mixed control for 118.608 active seconds, three cycles and ten fresh JVM sessions. Every scheduled action completed with zero browser errors. Equivalent Array Home checkpoints were 26.38, 32.42, 34.88 and 36.85 MiB after GC, with the same stable graphics counts after the first warmup. The final 20 replacement Runs held 30 geometries, 18 textures, 40 programs, 14 materials and eight composer targets as post-GC heap moved from 26.40 to 30.86 MiB. Fifty final quality round trips kept the same resource counts after the first switch. Interactive held 30 geometries, 19 textures, 47 programs and eight composer targets between trips 1 and 50. Ten final real context restorations (five per tier) repeated the expected canvas and recording invariants and settled at the same 29/18/43/14/8 and 29/26/50/14/11 counts. These short controls cover repeated cleanup, while the published Pass 6 run covers the longer mixed plateau. [Final mixed soak](../../../test-results/reference-pass61/qualification/final/lifecycle/mixed.log) · [Final lifecycle control](../../../test-results/reference-pass61/qualification/final/lifecycle/control.log)

The existing 1440×900 and 760×900 array connector core/halo hover assertions still fail at the same tooltip lookup and are also reproducible on the frozen Pass 5 build. The longest native frame gap is still visible in the detailed orbit receipts. The remaining remediation targets are the seek median and the generated footprint, particularly complete projector and SceneModel products and the documents' accounted plan geometry. Preserve the fixed test while profiling the small fixture's first-use allocation separately. [Known hover retake](../../../test-results/reference-pass61/qualification/interactions/known-hover/run.log) · [Frozen Pass 5 hover control](../../../test-results/reference-pass6/release/interactions/baseline.log)

## Reproduction

The stock browser and Node performance files are the original gate implementations. The local diagnostic phase build marks real calls around history, projection, planner, routing, camera and renderer boundaries. The diagnostic copy of the action loop keeps the same fresh JVM and 100 / 50 / 50 native actions and omits the orbit and soak stages. Use the full spec below for gate status. The published Pass 6 report includes the environment and original long lifecycle commands. [Full qualification method](PASS-6-PERFORMANCE.md#reproduction)

```sh
VITE_QA=1 npm run build
GGJAVA_PORT=5190 GGJAVA_WORKSPACE=/path/to/isolated/workspace npm run start
VJ_PASS6_LIFECYCLE=1 VJ_PASS6_BASE_URL=http://127.0.0.1:5190 \
  npm run perf:browser -- reference-world.spec.ts --workers=1
VJ_SUITE=perf VJ_PERF_OUTPUT_ROOT=/path/to/ignored/output \
  npx vitest run tests/perf/reference-world.test.mjs --exclude '**/test-results/**' \
  --execArgv=--expose-gc --maxWorkers=1 --fileParallelism=false
```
