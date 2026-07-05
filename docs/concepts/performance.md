---
title: Performance
description: Extractor benchmark results, graph cache strategy, persistent cache, and memory notes.
---

# Performance

Iconcat extracts icon catalogs from framework entry points by asking a bundler
for the reachable dependency graph, then scanning only the modules that belong
to that graph. This follows the same direction as Lingui's experimental
extractor work in PR #2572: keep the extractor bundler pluggable, support a
Rolldown-backed path, and traverse shared chunks so code-splitting does not hide
reachable modules.

## Graph Reuse And Cache

The dependency graph traversal is exposed as reusable extractor primitives:

- `traverseIconcatChunkGraph()` walks entry chunks, static imports, dynamic
  imports, and shared chunks once, then returns per-entry module ownership.
- `buildIconcatBundleFromGraph()` builds on that traversal and reads the
  reachable source modules for catalog extraction.

Bundler adapters should convert their native graph shape into
`IconcatChunkGraphNode[]` and call these helpers instead of reimplementing
chunk traversal. This keeps esbuild, Rolldown, and future framework integrations
on the same graph semantics.

Repeated extraction can pass `cache: createMemoryIconcatExtractionCache()` or a
custom `IconcatExtractionCache` implementation. The cache has two levels:

- Bundle cache: keyed by cwd, entries, exclude rules, and `bundler.cacheKey`.
  It stores the previous reachable bundle and validates it with content hashes
  for every reachable module before reusing it. If a module is changed or
  removed, Iconcat reruns the bundler and refreshes the graph.
- Module cache: keyed by file, source content hash, and extractor options. It
  reuses icon scanning results when a file is rewritten with identical content.

Content hash is the correctness boundary. mtime and file size are intentionally
not part of the public cache key because they can change when content does not.
The persistent cache may still use mtime and size internally as a fast path to
skip rereading unchanged files; if either value changes, Iconcat rereads the
file and compares the content hash.

The persistent cache uses a Merkle dependency graph. Each module stores:

```text
selfHash = hash(source content)
subtreeHash = hash(selfHash + sorted(direct child subtreeHash))
```

When a cached file changes but the old dependency graph still exists, Iconcat
updates the changed module code, refreshes the Merkle hashes, and reuses the
bundle graph. If an import graph change is not represented by the cached graph,
the next bundler miss refreshes the graph.

## Artifact Output Benchmark

Run:

```bash
pnpm run build:packages
pnpm run bench:iconcat-artifacts
```

This benchmark runs the current Iconcat CLI against real repository projects
instead of synthetic extractor fixtures:

- `site dogfood`: the documentation site using its own generated Iconcat CSS.
- `next app router / global`: the App Router example in global artifact mode.
- `next app router / page`: the same App Router example in page artifact mode.

The script warms each target once, then runs five measured extractions. It reads
the generated `catalog.json` and `manifest.json` to report catalog entries,
catalog-visible modules, icon count, warning count, CSS file count, and total
CSS bytes before and after gzip. This keeps the benchmark aligned with the
actual artifact handoff rather than CLI log formatting.

Example local result from this repository on July 5, 2026:

- Node.js `v22.22.2`
- pnpm `10.13.1`
- Linux `6.18.33.1-microsoft-standard-WSL2`
- CPU: Intel Core i7-12700KF, 10 cores / 20 threads

| Target          | Mode   | Entries | Catalog modules | Icons | Warnings | CSS files | CSS bytes | Gzip bytes |     Median |        Min |        Max |
| --------------- | ------ | ------: | --------------: | ----: | -------: | --------: | --------: | ---------: | ---------: | ---------: | ---------: |
| site dogfood    | global |      13 |              13 |    23 |        0 |         1 |    24,235 |      3,678 | 1,012.15ms | 1,004.58ms | 1,034.48ms |
| next app router | global |      15 |              15 |     7 |        0 |         2 |     4,527 |      1,676 |   783.97ms |   779.98ms |   784.34ms |
| next app router | page   |      15 |              15 |     7 |        0 |         3 |     4,761 |      1,964 |   784.57ms |   761.64ms |   967.35ms |

The App Router global result writes two CSS files because allowlisted icons are
emitted as a separate on-demand file. The page result writes three CSS files:
global priority CSS, route CSS for the reports segment, and the same on-demand
allowlist CSS. These numbers are a better signal for framework loading behavior
than extractor-only timings.

## Entry Graph Benchmark

Run:

```bash
pnpm run bench:extractor
```

The benchmark uses Vitest benchmark mode. It generates temporary synthetic
React/TypeScript projects and runs the same `extractIconCatalog()` pipeline with
both bundlers:

- `createEsbuildBundler()`
- `createRolldownBundler()`

Scenarios:

| Scenario      | Entries |             Entry-local modules | Shared modules |
| ------------- | ------: | ------------------------------: | -------------: |
| small         |       1 |                             100 |             20 |
| medium        |       4 |                   250 per entry |            100 |
| large         |       8 |                   500 per entry |            200 |
| x-large-pages |     120 | 45 per entry + 1 dynamic module |            600 |

The output is Vitest/tinybench benchmark output:

- `:cold`: first-pass extraction that asks the bundler for a fresh dependency
  graph.
- `:warm-cache`: repeated extraction with an already-warmed in-memory
  `IconcatExtractionCache`.
- `icons`: extracted catalog size.
- `hz`, `mean`, and `samples`: tinybench statistics for each bundler and
  scenario.

Example local result from this repository on July 5, 2026:

| Scenario      | esbuild cold | esbuild warm-cache | Rolldown cold | Rolldown warm-cache |
| ------------- | -----------: | -----------------: | ------------: | ------------------: |
| small         |      18.73ms |            10.80ms |       34.65ms |             10.49ms |
| medium        |     133.22ms |            94.89ms |      152.71ms |             91.57ms |
| large         |     497.80ms |           365.14ms |      508.51ms |            377.83ms |
| x-large-pages |        1.36s |           592.46ms |         1.68s |            617.16ms |

## Persistent Cache Benchmark

Run:

```bash
pnpm run bench:extractor:persistent
```

The persistent benchmark uses the `x-large-pages` scenario and compares:

- `cold`: no cache.
- `memory-warm`: in-process memory cache.
- `persistent-warm`: a new process-style cache instance reading
  `.iconcat/cache/extractor-v1.json`.
- `persistent-same-content`: one file is rewritten with identical content.
- `persistent-leaf-change`: one leaf module changes its icon string without
  changing imports.

Example local result from this repository on July 5, 2026:

| Bundler  |                    Mode | Duration | Bundle Hits | Bundle Misses | File Hash Hits | File Hash Misses | Module Hits | Modules |
| -------- | ----------------------: | -------: | ----------: | ------------: | -------------: | ---------------: | ----------: | ------: |
| esbuild  |                    cold |    1.39s |           - |             - |              - |                - |           - |    6240 |
| esbuild  |             memory-warm | 550.99ms |           - |             - |              - |                - |           - |    6240 |
| esbuild  |         persistent-warm | 300.07ms |           1 |             0 |           6240 |                0 |        6240 |    6240 |
| esbuild  | persistent-same-content | 283.86ms |           1 |             0 |           6239 |                1 |        6240 |    6240 |
| esbuild  |  persistent-leaf-change | 443.45ms |           1 |             0 |           6239 |                1 |        6239 |    6240 |
| rolldown |                    cold |    1.60s |           - |             - |              - |                - |           - |    6240 |
| rolldown |             memory-warm | 563.16ms |           - |             - |              - |                - |           - |    6240 |
| rolldown |         persistent-warm | 494.55ms |           1 |             0 |           6240 |                0 |        6240 |    6240 |
| rolldown | persistent-same-content | 300.55ms |           1 |             0 |           6239 |                1 |        6240 |    6240 |
| rolldown |  persistent-leaf-change | 404.36ms |           1 |             0 |           6239 |                1 |        6239 |    6240 |

## Memory Benchmark

Run:

```bash
pnpm run bench:extractor:memory
```

The memory script uses the `x-large-pages` scenario and runs Node with
`--expose-gc`. It reports:

- `Heap Delta` and `RSS Delta`: local runtime observations around one
  extraction. RSS can move with native bundler allocators and should be treated
  as a rough signal, not a stable threshold.
- `Cache Payload`: the retained cache payload owned by Iconcat's in-memory
  cache, including cached bundle source text and serialized module icon results.
  This is the stable number to compare when changing cache design.

Example local result from this repository on July 5, 2026:

| Bundler  |            Mode | Heap Delta |  RSS Delta | Cache Payload | Modules |
| -------- | --------------: | ---------: | ---------: | ------------: | ------: |
| esbuild  |            cold |   6.23 MiB | 114.23 MiB |      0.00 MiB |    6240 |
| esbuild  |     cache-prime |  17.26 MiB |   8.71 MiB |      5.66 MiB |    6240 |
| esbuild  |      warm-cache |  -0.00 MiB |   0.84 MiB |      5.66 MiB |    6240 |
| esbuild  | persistent-warm |   0.28 MiB |   0.23 MiB |      5.66 MiB |    6240 |
| rolldown |            cold |   8.32 MiB | 993.06 MiB |      0.00 MiB |    6240 |
| rolldown |     cache-prime |  16.29 MiB |  81.34 MiB |      5.66 MiB |    6240 |
| rolldown |      warm-cache |  -0.07 MiB |   3.89 MiB |      5.66 MiB |    6240 |
| rolldown | persistent-warm |   0.29 MiB |   0.29 MiB |      5.66 MiB |    6240 |

## Notes

The benchmark is intentionally not a CI threshold yet. Bundler timings vary by
CPU, filesystem, package manager cache state, and native allocator behavior.
Use it as a repeatable local baseline when changing dependency graph traversal,
source scanning, cache design, or bundler integration.

For real app validation, run the affected example build after the benchmark so
the framework-specific CSS injection path is covered as well.
