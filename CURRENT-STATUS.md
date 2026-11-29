# GGJavaEZ current status

**Canonical branch — main.** The preserved `reference-convergence` branch records the original convergence and handoff.

**Engineering verdict — NOT READY.**

| Fixed gate | Current measurement | Limit | Status |
| --- | ---: | ---: | --- |
| Seek p50 | 66.57 ms | ≤55 ms | Fail |
| Home p95, full suite | 155.21 ms | ≤152 ms | Fail |
| 200-record presentation retention | 150.13% | ≤25% | Fail |
| 5,000-record presentation retention | 28.67% | ≤25% | Fail |
| 20,000-record presentation retention | 23.15% | ≤25% | Pass |
| Rich semantic retention | 353.87 MiB | ≤390 MiB | Pass |

The matched Home repeat passed at 126.67 ms. The full suite still supplies the formal Home result. The consolidation preserves the recorded evidence and product checkpoint.

The next engineering step is [Claude Code's independent blocker diagnosis](handoff/CLAUDE-BLOCKER-PROMPT.md). Continue to the final whole-product audit after resolving the fixed blockers. See [browsable evidence](evidence/README.md) and the [cleanup receipt](handoff/SAFE-TO-CLEAN-OLD-COMPUTER.md).
