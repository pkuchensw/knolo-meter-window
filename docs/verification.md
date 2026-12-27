# Reproducing the checks

The release was exercised on Windows x64 with Node.js 24.14.1 and npm 11.11.0. The CLI, Box and MCP versions match the challenge's published versions. All operational data is fictional. All five portable receipts came from real local MCP queries.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run check
```

## Evidence flow

1. [Box and MCP host](../lib/knolo.mjs) writes five input cards to a new temporary directory. Only the files scope is enabled. Memory, transcripts and skills have empty root lists. Box builds and exports the V5 image under Apache-2.0.
2. [Local workflow](../lib/workflow.mjs) checks the export pin, mounts the unchanged file with principal `box:reader` and starts an isolated stdio session. There is no HTTP listener. The host calls `knolo_verify`, searches one quoted phrase per card, then exports redacted receipts and runs the official verify and cite commands. Redaction hides the caller. The fixed synthetic query phrase stays visible.
3. [Receipt binding](../lib/bind.mjs) replays the search, checks the expected query, approved hit, object path and complete input. [The reader](../lib/evidence.mjs) checks ordered pages byte for byte against the pinned chunk before it interprets a live result. The receipt identifies the search. The saved page ranges are observations from that separate host run.
4. [An independent checker](../lib/check.mjs) checks the arithmetic certificate. In the browser, Knolo Core replays the saved search rather than launching an MCP server. The browser verifies the image digest and each citation with Web Crypto and reads the full object from that image.

| Query phrase | Bytes returned by search | Full object bytes | Decision |
| --- | ---: | ---: | --- |
| overlapping rollout counters | 1,600 | 1,663 | UNRESOLVED, 20–22 |
| exactly at quota | 1,600 | 1,639 | WITHIN, 20 |
| confirmed quota excess | 1,600 | 1,649 | OVER, 21 |
| conflicting interval reports | 1,600 | 1,696 | CONFLICT |
| missing meter coverage | 1,460 | 1,460 | UNRESOLVED, at least 12 |

The [complete outputs](../evidence/results.json) include exact CLI results, observed page ranges and independently checkable decisions. The [main receipt](../evidence/window.receipt.json) returns bytes [0,1600). An incomplete excerpt cannot be parsed as an accepted card. The final 63 bytes carry the QUEUE row.

## Coverage and limits

- The 20 Node tests include all 15,750 decisions for 175 combinations of three exact readings, ten target intervals and nine limits. The oracle enumerates all 81 four-slot histories with slot counts from 0 to 2.
- A second oracle checks 2,000 seeded interval reports over 256 possible histories each. Other tests cover missing ceilings, conflicts outside the target, a zero limit and large integer totals.
- The tests pair each valid receipt with the four other questions. All 20 mismatches are refused. A changed limit, a wrong state root, a stalled page cursor, an incorrect byte range and unsupported verdicts also fail.
- An isolated Edge run loaded the HTML directly from disk, switched all five scenarios and both languages, checked a custom report, saved a result, and inspected layouts at widths from 340 to 1,360 pixels. No external requests or page errors were observed. A separate copy with a changed citation digest stopped before presenting a decision. This browser smoke check is separate from the Node suite.

To regenerate the offline file, use `node bin/render.mjs`. For an independent copy of the five receipts in a **new** directory, use `node bin/capture.mjs out`. Receipt IDs, timings and citation digests will differ between runs. The archived release remains unchanged.
