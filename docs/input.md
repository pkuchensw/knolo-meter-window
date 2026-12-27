# Use a local report

Use a single additive counter for one population, one clock and one revision. Examples include search calls, completed jobs or printed labels. Subtract any cumulative snapshots first, accounting for recorded resets. A row is an interval count. Ratios, averages, quantiles, distinct users and readings from different filters need different models.

Copy [release.json](../data/release.json) into a file named `sample.local.json` or paste the same JSON in **Use my data** in the viewer.

| Field | Convention |
| --- | --- |
| metric | Lowercase ASCII identifier, starting with a letter. Up to 40 characters, including digits and underscores. |
| start | An exact UTC minute such as `2026-12-01T14:00Z`. |
| minutes | Length of a slot in whole minutes, 1 through 1,440. |
| slots | Number of slots, 1 through 96. |
| target | `from`, `to`, `limit`. The limit is inclusive. |
| rows | Up to 256 observations. Each needs `id`, `from`, `to`, `min` and `max`. |
| id | Unique uppercase identifier starting with A–Z, up to 20 characters. Digits, hyphens and underscores are allowed after the first letter. |

All intervals use integer slot boundaries. The first boundary is zero. A row with `from=2` and `to=4` spans slots 2 and 3. Set min equal to max for an exact observation. Count values and limits must be integers between zero and one billion. An absent observation allows uncertainty. An observed zero constrains the result. Use unique JSON field names and no additional fields.

```sh
node bin/meter.mjs solve sample.local.json
node bin/meter.mjs local sample.local.json
```

The first command returns a decision and certificate without dependencies. The second uses the locked Knolo tools. It copies one validated numeric report into an isolated temporary directory, switches off private scopes, builds and exports a local image, retrieves its evidence, verifies a fresh receipt and removes the temporary directory. Its output summarizes that run. It does not create a persistent evidence bundle.

Keep proprietary IDs, raw queries and personal identifiers out of reports. Pasted reports stay in browser memory unless you choose **Save JSON**. A saved file includes the pasted input. The example directory and release should contain only the synthetic test data.

If a report says CONFLICT, check every row identified by the cycle. Removing any row to force a preferred answer would change the claim.
