# GGJavaEZ engineering status

**Canonical branch — main.** See the [current project status](../CURRENT-STATUS.md).

**Candidate verdict — NOT READY.**

| Fixed gate | Current measurement | Limit | Result |
| --- | ---: | ---: | --- |
| Seek p50 | 66.57 ms | ≤55 ms | FAIL |
| Home p95, full native suite | 155.21 ms | ≤152 ms | FAIL |
| 200-record presentation retention | 150.13% | ≤25% | FAIL |
| 5,000-record presentation retention | 28.67% | ≤25% | FAIL |
| 20,000-record presentation retention | 23.15% | ≤25% | PASS |
| Rich semantic retention | 353.87 MiB | ≤390 MiB | PASS |

The matched candidate Home repeat passed at 126.67 ms. The full native suite supplies the formal Home result. Seek p95 (87.46 ms) and Focus p95 (117.28 ms) passed their fixed budgets. The migration payload records product commit `33871928e070b79ba5484238eef52c34d0095e66`.

After recovery, run Claude Code as an independent performance and memory diagnostician with the [blocker prompt](CLAUDE-BLOCKER-PROMPT.md). Continue toward the final whole-product audit after resolving the remaining gates.
