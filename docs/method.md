# Why a range can be exact

In the example, each entry below counts events in one five-minute slot starting at 14:00 UTC.

| Feasible history | 14:00 | 14:05 | 14:10 | 14:15 | 14:20 | 14:25 | Rollout |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Low | 3 | 6 | 12 | 8 | 4 | 8 | **20** |
| High | 5 | 4 | 12 | 10 | 2 | 8 | **22** |

Each history reproduces the four rolling totals of 21, 26, 24 and 20. Each has 9 calls in the first ten minutes. Both satisfy the queue estimate of 3 to 5 in the first slot.

Let A denote the first slot. The second slot is 9 − A. ROLL2 contains that second slot plus the rollout, so the rollout is 26 − (9 − A), or **17 + A**. That pins the range to [20, 22]. The two rows above show the endpoints can actually happen. The limit is inclusive. Recheck the second slot to decide.

## General method

Let P[i] be the number of events before slot i. Each observation of [a,b) supplies two inequalities.

```text
P[b] − P[a] ≤ max      edge a → b with weight max
P[a] − P[b] ≤ −min     edge b → a with weight −min
P[i] − P[i+1] ≤ 0      one nonnegativity edge per slot
```

The graph has one vertex per boundary. An edge path adds the inequalities and cancels all intermediate prefix terms.

1. Relax all edges from an implicit zero-cost super-source. A negative cycle is a contradiction certificate. It identifies readings that cannot jointly hold, without identifying a faulty instrument.
2. For target [s,t), the shortest path from s to t gives an upper bound. Reverse the direction and negate the distance for the lower bound. Nonnegativity always gives a finite lower bound.
3. For a finite endpoint, add the reverse inequality to impose equality. There is no negative cycle because the bound came from a shortest path. The resulting integer potentials give a feasible history by taking successive differences. Absolute prefix offsets cancel.
4. A missing upper path leaves at least one uncovered target slot. Every slot covered by a reading has a forward path across it, using backward zero edges when necessary. If one slot is uncovered, increasing it preserves every observation. Its index is the unboundedness certificate.
5. If the minimum already exceeds the limit, report OVER even if the maximum is unbounded. If the maximum is at most the limit, report WITHIN. Otherwise report UNRESOLVED. When a known exact interval encloses the target by one slot, that slot alone can settle the decision. The suggested read is one sufficient option.

The [solver](../lib/solve.mjs) uses Bellman–Ford and O(VE) work. The [checker](../lib/check.mjs) never calls it. It independently reconstructs inequalities from reading IDs, checks each endpoint path, sums every window over the supplied histories, checks the decision and verifies any next-read advice. For infeasible or unbounded cases it checks the cycle or free slot. Counts are whole numbers and the input limits preserve exact integer arithmetic in JavaScript.

## What is verified

The Knolo receipt identifies a search and permitted hit against an image. It does not log subsequent reads, measure actual demand or authenticate an operator. The host checks the selected object, state root, byte ranges and complete record separately. The arithmetic checker is conditional on one counter, scope, clock, snapshot and counting convention. If those assumptions fail, reconcile the sources first.

The viewer replays archived evidence locally. Pasted custom data runs through the arithmetic checker alone and is labeled as such. The Node `local` command runs a new MCP session for a custom report.
