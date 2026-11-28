# Pass 6.2 — Seek median and presentation retention

**Candidate verdict — NOT READY.**

Pass 6.2 started at `5d8d8da6a34cb729d3020fb7b652330920e7fcbb` on `reference-convergence`. The measured product source is `2fae03a`. It used the fixed application actions, source payload, generated corpora, sample counts, heap denominator and budgets on an Apple M1 Pro with Chrome 158.0.8127.37, Node 24.22.1 and JDK 26.0.2.1. The protected `main` tip is `cd4bd85d4f1221b2cecb6babdd6227ccfe058e24`. [Pass 6.1 qualification](PASS-6_1-REMEDIATION.md)

## Native Seek

The fixed action fills the public range input, waits for both the slider and timeline to publish the desired cursor, then waits for two animation frames. The end-to-end result includes Playwright command delivery, asynchronous browser and driver scheduling, and the two-frame completion condition. Full visual settle is a separate diagnostic.

| Measurement | Initial Pass 6.2 baseline | Fixed candidate |
| --- | ---: | ---: |
| Native seeks | 100 | 100 |
| p50 | 66.73 ms | 66.57 ms |
| p95 | 99.63 ms | 87.46 ms |
| Max | 204.72 ms | 204.85 ms |

[Baseline raw report](../../../test-results/reference-pass62/baseline/browser/browser-world-performance.json) · [Candidate raw report](../../../test-results/reference-pass62/qualification/browser/browser-world-performance.json)

The retained Pass 6.1 browser phase trace marks native event entry, the desired cursor’s DOM commit, both animation frames and the driver return. It uses eight seeks for attribution. The fresh Pass 6.2 baseline uses 100 seeks for the complete timing distribution. The baseline driver spans were 27.13 ms median for the input command, 11.73 ms for the subsequent accessibility assertions, and 28.14 ms for the final two-frame boundary. Medians from different spans cannot be added or subtracted to produce an adjusted gate.

| Measurement boundary | Archived attribution |
| --- | ---: |
| Browser probe to native input listener | 3.78 ms median |
| Cursor dispatch and host lens publication | Each ≤0.10 ms across the eight samples |
| Runtime history materialization | 1.40 ms median |
| Scene projection | 2.30 ms median |
| Canonical layout | Reused during seeks. Appends index incoming events |
| Clustering | Below the mark’s 0.10 ms precision at these cuts |
| Flow endpoint resolution and topology accounting | 6.90 ms median combined. Complete prefix accounting remains synchronous |
| Current-event Flow lookup | ≤0.10 ms across the eight samples |
| Reference topology | 0.40 ms median |
| Presentation plan | 11.50 ms median including Flow accounting |
| DOM input to matching cursor commit | 17.82 ms median |
| First animation frame to second | 16.39 ms median |
| Driver two-frame composition span | 30.00 ms median |
| Additional time to settle | 215.82 ms median |

Flow endpoint resolution and accounting dominated the measured application planner. The browser trace brackets both as one synchronous span. Prefix construction itself returns an iterator. Endpoint work runs when the planner consumes it. React reconciliation and commit share the native input-to-DOM span, and rendered label preparation is inclusive in the renderer boundary. Browser scheduling accounts for substantial wall time after the product publishes the correct cursor. The 55 ms native gate stays in force. [Browser timestamps](../../../test-results/reference-pass61/diagnostics/candidate-final/browser-boundaries.json) · [Application marks](../../../test-results/reference-pass61/diagnostics/candidate-final/summary.json)

A separate replay of the captured 9,852-event JVM recording measured 100 spread seeks in each checkout from the same source. Frozen and candidate medians were 2.76 / 3.12 ms for history, 1.59 / 1.66 ms for projection, and 9.97 / 10.48 ms for planning in that Node sample. This kernel did not show a real-recording speedup. A further 100-sample instrumented pass split median Flow endpoint resolution (4.91 ms) from the remaining scan, accounting and emission work (3.34 ms). The per-prefix graph lookup, after the current-cut lookup had established the prefix, was below 0.01 ms. Clustering took 0.01 ms and route geometry 0.16 ms. These subphase diagnostics include instrumentation overhead and the planner still has presentation costs outside these named spans. A separate digest matched exactly for layout, scenes, Flow reasons, and plan output over 200 arbitrary and adjacent cuts with Trace off, current, relevant and all. [Frozen replay](../../../test-results/reference-pass62/qualification/replay/real-prefix-frozen.json) · [Candidate replay](../../../test-results/reference-pass62/qualification/replay/real-prefix.json) · [Marked replay](../../../test-results/reference-pass62/qualification/replay/real-prefix-phases.json)

## Ownership changes

- Flow selection finds a reducer-generated edge by its accepted event ordinal and searches that event’s edge range. The lookup verifies the complete ID and keeps an exact fallback for opaque edge IDs. Flow resolution reads the indexed event witness directly and adjacency uses the already captured edge ordinals. Topology reuses ordered evidence and skips display-text formatting for flows that require neither formatted text nor consumer evidence.
- The projector and Flow catalog share the accepted witness vector for canonical event IDs. Opaque fixture IDs and forks retain independent exact witnesses. Prefix boundaries, trace provenance, Flow ordering and accounting remain available to consumers.
- The projector builds an immutable entity table and ordered ID arrays directly from a reconstructed prefix. Sparse incremental updates continue to share persistent paths. Projected nodes, rows, anchors and evidence use the existing contracts.
- Terminal layout releases construction-time row order, occupancy, memberships and placement work tables. The finished lookup tables reuse the exact published anchor and placement entries and shed the live append paths. Standalone synthetic extensions can rebuild the work tables and keep the existing placement. Completed Seek reads the published layout directly.
- Route caches, connector geometry, labels, motion plans, array and collection windows, renderer resource ownership and runtime history use the same policies and representations as Pass 6.1. The Flow change affects evidence lookup and scanning.

## Pareto experiments

All rows use the fixed 100 native actions and all three unchanged Node retention workloads. The first four candidate rows use the isolated Seek portion of the native suite and include the same fresh JVM and five cold restores. The final full suite repeats the candidate with the original complete spec. Timing deltas compare against the fresh baseline and the same percentile. Retention changes are percentage points.

| Candidate | Seek p50 / p95 / max, ms | Δ p50 / p95, ms | 200 Δ | 5k Δ | 20k Δ | Decision |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Fresh Pass 6.1 control | 66.73 / 99.63 / 204.72 | — | 170.09% | 36.76% | 30.27% | Baseline |
| Accepted witness vector and terminal scratch release | 66.37 / 84.29 / 173.39 | −0.36 / −15.34 | −9.71 | −4.16 | −3.76 | Kept |
| Flat finished layout and projected catalogs, short Flow text path and larger temporary endpoint memo | 66.54 / 98.76 / 263.14 | −0.19 / −0.87 | −13.15 | −5.96 | −4.93 | Kept the compact catalogs and short text path. Dropped the memo increase |
| Index only reference-bearing projector owners | 66.23 / 68.60 / 152.32 | −0.50 / −31.03 | −5.96 | −5.91 | −4.96 | Rejected. The extra bookkeeping saved only 22,648 bytes at 20k versus the preceding row and increased the two smaller ratios |
| Resolve edge selection through emitting-event range, original endpoint memo bound restored | 66.84 / 118.51 / 260.66 | +0.11 / +18.88 | −19.97 | −8.09 | −7.13 | Kept for memory. Seek p95 passed in the full and matched repeat, and the initial p95 miss remains recorded |

[Witness candidate](../../../test-results/reference-pass62/index-layout/) · [Catalog candidate](../../../test-results/reference-pass62/flat-catalogs/) · [Sparse reference experiment](../../../test-results/reference-pass62/sparse-references/) · [Event-range candidate](../../../test-results/reference-pass62/event-range/)

The unchanged generated harness also exercised 100 history seeks and the live single-event scaling test. At 20k, the median projection moved from 26.93 to 22.97 ms, the separately measured Flow-prefix query from 16.50 to 13.05 ms, and MEDIUM planning from 22.72 to 19.05 ms. Initial layout at this size took 95.15 ms including terminal compaction versus 71.48 ms in the fresh baseline. The candidate uses that one-time work to retain a smaller layout. The live scene-update scaling ratio was 0.99× against 2×, with untouched object identity checked for every sample. [Generated timings](../../../test-results/reference-pass62/event-range/node/modern-world-performance.json)

## Presentation bytes and first use

| Corpus | Baseline semantic bytes | Baseline presentation bytes | Candidate semantic bytes | Candidate presentation bytes | Δ presentation bytes | Candidate ratio | Budget |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 200 | 941,320 | 1,601,136 | 943,584 | 1,416,584 | −184,552 | 150.13% | 25% |
| 5,000 | 12,373,080 | 4,548,344 | 12,372,936 | 3,547,912 | −1,000,432 | 28.67% | 25% |
| 20,000 | 55,774,416 | 16,884,792 | 55,806,976 | 12,917,144 | −3,967,648 | 23.15% | 25% |

The largest fixed candidate stage deltas at 20k were the scene (4,850,056 bytes), projector indexes (3,924,528 bytes) and layout (3,398,416 bytes). The Flow stage’s incremental delta went from +535,936 to −622,208 bytes. It is a post-GC sample difference between two construction stages and can include allocation and GC variation in other owners. At 5k, the layout (1,290,056 bytes), scene (1,226,952 bytes) and three plans plus endpoint resolution (852,616 bytes) still dominate. At 200 the last stage alone measured 1,258,976 bytes. The fixed test includes the first-use interval, so these measured totals include code and metadata allocated during that work. [Baseline fixed heap](../../../test-results/reference-pass62/baseline/node/modern-world-performance.json) · [Candidate fixed heap](../../../test-results/reference-pass62/event-range/node/modern-world-performance.json)

The isolated V8 control begins with the same recorded semantic owner alive in both fresh processes. One process constructs layout, projector, scene, Flow catalog, router and all three final plans. It validates the result, lets all seven top-level owner handles go, yields across event-loop turns, runs explicit GC, and checks that every weak reference has cleared. It repeats these boundaries three times. The companion process imports the same modules and uses the same boundaries and collections without constructing presentation.

| 200-record control | Heap after semantic setup | First boundary Δ | Second boundary Δ | Third boundary Δ | Warmed owned heap Δ vs third boundary |
| --- | ---: | ---: | ---: | ---: | ---: |
| No presentation construction | 19,266,376 | −680,968 | −673,464 | −672,160 | — |
| Construct and release | 19,274,480 | +923,504 | +965,592 | +1,044,800 | +585,832 |

Most growth appeared on first use and the second and third cycles still grew by 121,296 bytes combined. Released-owner growth and the warmed presentation payload are both visible in the fixed gate’s before/after interval. They are separate diagnostic observations. The controls use their own worker and snapshot boundaries. Neither substitutes for the fixed denominator or authorizes subtracting V8 code from measured retention. [Construct-and-release receipt](../../../test-results/reference-pass62/control/200-discard/measurements.json) · [No-construction receipt](../../../test-results/reference-pass62/control/200-noop/measurements.json)

The 200-record baseline snapshot gained 1,632,312 shallow bytes in V8’s code category after three discarded constructions, even with all seven owners collected. The no-construction control gained 10,712 code bytes at the same boundary. The candidate gained 1,631,224 code bytes. In the candidate process its measured heap rose 1,036,616 bytes after all three releases, then another 553,880 bytes with the warmed presentation held. The two measures have different scopes because the snapshots classify shallow object bytes and the GC readings track total heap use across the boundary. [No-construction category diff](../../../test-results/reference-pass62/control/200-noop/discard-categories.txt)

The warmed snapshots below compare the third-discard boundary against the fourth build with all seven owners live, then compare that delta with the frozen checkout. These are shallow category deltas. Indexed stage measurements above attribute ownership at the layout, projector, scene, Flow and plan boundaries.

| Corpus | Leading V8 category | Frozen warmed increment | Candidate warmed increment | Change |
| ---: | --- | ---: | ---: | ---: |
| 200 | Array and backing tables | 201,112 | 173,568 | −27,544 |
| 200 | Object | 173,760 | 158,088 | −15,672 |
| 200 | Heap number | 96,768 | 95,008 | −1,760 |
| 5,000 | Array and backing tables | 2,215,656 | 1,548,328 | −667,328 |
| 5,000 | Object | 1,577,192 | 1,351,288 | −225,904 |
| 5,000 | Object shape | 270,048 | 322,720 | +52,672 |
| 20,000 | Array and backing tables | 9,536,864 | 7,721,032 | −1,815,832 |
| 20,000 | Object | 5,563,872 | 4,668,384 | −895,488 |
| 20,000 | Object shape | 4,016,440 | 4,016,456 | +16 |

[200 snapshot categories](../../../test-results/reference-pass62/control/200-candidate/owner-categories.txt) · [5k snapshot categories](../../../test-results/reference-pass62/control/5000-candidate/owner-categories.txt) · [20k snapshot categories](../../../test-results/reference-pass62/control/20000-candidate/owner-categories.txt)

## Final evidence

| Gate | Fixed candidate result | Limit | Status |
| --- | ---: | ---: | --- |
| Seek p50, 100 samples | 66.57 ms | ≤55 ms | FAIL |
| Seek p95, 100 samples | 87.46 ms | ≤112 ms | PASS |
| Focus p95, 50 captured cells | 117.28 ms | ≤125 ms | PASS |
| Home p95, 50 actual commands | 155.21 ms | ≤152 ms | FAIL |
| 200-record generated presentation | 150.13% | ≤25% | FAIL |
| 5k-record generated presentation | 28.67% | ≤25% | FAIL |
| 20k-record generated presentation | 23.15% | ≤25% | PASS |
| Rich semantic retention, 190,031 events | 353.87 MiB | ≤390 MiB | PASS |

The untouched native runner completed all ten stages, with 25 of 27 required browser gates passing, zero stage failures and zero browser errors. All five active orbit sizes passed with a worst p95 of 17.60 ms. The fixed orbit soak passed. Seek p95 recovered from 118.51 ms in the candidate’s Seek-only run. The full run retained its Home p95 miss. Home median was 113.97 ms. Its three slowest samples spent 111.27–123.62 ms in the click command, followed by 4.17–7.46 ms in the assertion span and 27.42–39.02 ms in the composition span. Both runs remain in the record. [Fixed browser report](../../../test-results/reference-pass62/qualification/browser/browser-world-performance.json) · [Candidate Seek-only distribution](../../../test-results/reference-pass62/event-range/browser/summary.json)

The matched action repeat rebuilt Pass 6.1, matched its published QA asset hashes and served both sets of assets from the same bridge and port. Each case independently ran the same JVM source, five cold restores, 100 native range actions and 50 Focus and Home pairs. Seek p50 / p95 / max was 66.16 / 79.65 / 169.39 ms on Pass 6.1 and 66.51 / 99.38 / 207.59 ms on Pass 6.2. Focus p95 was 116.96 / 118.50 ms, and Home p95 was 115.29 / 126.67 ms. The candidate passed both protected camera limits in the repeat. The full run still supplies the formal gate result, including its Home miss. The comparison establishes that the Home miss is intermittent on the candidate. Its precise cause remains unresolved. [Asset verification](../../../test-results/reference-pass62/qualification/action-pair/baseline-asset-verification.log) · [Matched baseline](../../../test-results/reference-pass62/qualification/action-pair/frozen/summary.json) · [Matched candidate](../../../test-results/reference-pass62/qualification/action-pair/event-range/summary.json)

The rich semantic run retained 353.87 MiB and 186 checkpoints for 190,031 normalized events. The production entry measured 72,472 bytes gzip against 500,000, with Monaco and Cinematic remaining separate. Application typecheck, reference typecheck, lint, production build and artifact checks passed. The source, golden and reference suite passed 1,998 checks with seven configured skips. Real-JVM acceptance passed 191 checks with four manifest-declared expected failures. [Rich semantic receipt](../../../test-results/reference-pass62/qualification/rich/performance.json) · [Production assets](../../../test-results/reference-pass62/qualification/production-build.json) · [Source tests](../../../test-results/reference-pass62/qualification/checks/source.log) · [JVM acceptance](../../../test-results/reference-pass62/qualification/checks/acceptance.log)

### Visual and graphics evidence

All six real-JVM checks passed on the built candidate. Person Hero and Focus retained the age write, Series retained the proved return to its consumer, and the array retrace preserved the written cell and anchor. The exception tests covered both unwind and terminal state. Dense Home and manual CLOSE passed in Interactive and Cinematic. The 749,000-pixel world crop differed by more than two channel levels in at most 23 pixels across 14 matched images. The six direct cut receipts matched on camera pose, cursor, accounting, curve kinds and visible structural-label count. The Dense Home counts match Pass 6.1 at 62 and 78 draws and 57,896 and 73,209 triangles. The whole-frame GPU p95 was 2.36 ms in Interactive and 4.69 ms in Cinematic in the matched stationary sample. [Visual test receipt](../../../test-results/reference-pass62/qualification/visual/run.log) · [Capture comparison](../../../test-results/reference-pass62/qualification/visual/world-pixel-comparison.json) · [Tier resources and GPU samples](../../../test-results/reference-pass62/qualification/visual/gpu.jsonl)

### Lifecycle regression

The 120.465-second active mixed soak completed three cycles and ten fresh JVM recordings with zero errors. Equivalent Array Home checkpoints used 26.39, 32.43, 35.00 and 36.82 MiB after GC. Geometry, texture, program, material and composer counts stabilized after the first cycle. The isolated controls passed 20 replacement Runs, 50 quality round trips and ten WebGL restorations across both tiers. Replacement Runs kept 30 geometries, 18 textures, 40 programs, 14 materials and eight composer targets. After recovery Interactive settled at 29 geometries, 18 textures, 43 programs, 14 materials and eight composer targets. Cinematic settled at 29, 26, 50, 14 and eleven. The short-run heap still grew across the mixed cycles. The longer same-document plateau evidence remains in the Pass 6 soak. [Mixed lifecycle](../../../test-results/reference-pass62/qualification/lifecycle/mixed.log) · [Repeated replacement and recovery](../../../test-results/reference-pass62/qualification/lifecycle/control.log) · [Long soak](PASS-6-SOAK.md)

### Remaining blockers

Seek still needs to cut at least 11.57 ms from the fixed-run median. The 200-record and 5k cases exceed their same-run byte budgets by 1,180,688 and 454,678 bytes. The 200-record controls establish both substantial first-use code residency and a warmed presentation payload above the fixed example’s byte limit. The Home outliers need a repeatable full-suite result within budget. Keep all measurements and budgets in force for the next targeted qualification.

The static and virtualized array connector-hover assertions are pre-existing on Pass 5, Pass 6 and Pass 6.1 at 1440×900 and 760×900. Peripheral Dense CLOSE and forensic clipping remain in the existing visual backlog. The independent audit stays closed while the fixed blockers remain.
