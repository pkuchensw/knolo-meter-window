# Notices and attribution

The original Meter Window example, synthetic observations, proof checker, host integration, interface, tests and documentation are offered under [Apache License 2.0](LICENSE). OpenAI Codex wrote the original material and ran the tests. The archived receipts and citation objects are output from the named tools.

## Standalone HTML

The offline viewer embeds portions of **Knolo Core 6.2.4** from the [Knolo project](https://github.com/HiveForensics-AI/knolo-core), by the Knolo contributors. The package is distributed under [Apache-2.0](https://github.com/HiveForensics-AI/knolo-core/blob/main/LICENSE). Its published JavaScript modules were bundled and minified for this standalone viewer without changing the verification logic. The HTML includes a copy of the license and a visible attribution. Knolo does not endorse this example or vouch for the underlying meter readings.

## Rebuild dependencies

The [lockfile](package-lock.json) pins the npm distribution inputs. No node_modules directory is part of this release.

- `@knolo/box` 0.1.2, `@knolo/cli` 6.2.11, `@knolo/core` 6.2.4, `@knolo/mcp` 0.2.4, `@knolo/tools` 0.2.2 and `@knolo/exchange` 0.1.1 are Apache-2.0.
- `@modelcontextprotocol/core` and `@modelcontextprotocol/server` 2.6.0 declare Apache-2.0 and include notices for earlier MIT contributions. Their own license files govern their use.
- TypeScript 5.9.3 and OpenTelemetry API 1.9.1 are Apache-2.0. Zod 4.6.7 and the build tool esbuild-wasm 0.28.2 are MIT.

Only the browser-reachable portion of Knolo Core and the original application code are bundled in the HTML. The renderer checks the bundle input list. No third-party images, fonts or customer reports are included.
