#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const runs = readPositiveInteger('ICONCAT_BENCH_RUNS', 5)
const warmups = readPositiveInteger('ICONCAT_BENCH_WARMUPS', 1)

const targets = [
  {
    name: 'site dogfood',
    mode: 'global',
    cwd: 'apps/site',
    catalog: '.iconcat/catalog.json',
    manifest: '.iconcat/manifest.json',
  },
  {
    name: 'next app router',
    mode: 'global',
    cwd: 'examples/next-app-router',
    catalog: '.iconcat/catalog.json',
    manifest: '.iconcat/manifest.json',
  },
  {
    name: 'next app router',
    mode: 'page',
    cwd: 'examples/next-app-router',
    env: { ICONCAT_MODE: 'page' },
    catalog: '.iconcat/page-mode/catalog.json',
    manifest: '.iconcat/page-mode/manifest.json',
  },
]

main()

function main() {
  const samples = []

  for (const target of targets) {
    for (let index = 0; index < warmups; index += 1) {
      runExtraction(target)
    }

    const targetRuns = []
    for (let index = 0; index < getRunCount(); index += 1) {
      targetRuns.push(runExtraction(target))
    }
    samples.push(summarizeTarget(target, targetRuns))
  }

  printSummary(samples)
}

function getRunCount() {
  return runs
}

function runExtraction(target) {
  const cwd = resolve(root, target.cwd)
  const start = performance.now()
  const result = spawnSync('pnpm', ['exec', 'iconcat', 'extract'], {
    cwd,
    env: {
      ...process.env,
      ...target.env,
    },
    encoding: 'utf8',
  })
  const durationMs = performance.now() - start

  if (result.status !== 0) {
    process.stderr.write(result.stdout)
    process.stderr.write(result.stderr)
    process.exit(result.status || 1)
  }

  const catalog = readManifest(resolve(cwd, target.catalog))
  const manifest = readManifest(resolve(cwd, target.manifest))
  const cssFiles = getManifestFiles(manifest)
  const cssSize = getCSSSize(cwd, target.manifest, cssFiles)

  return {
    entries: Object.keys(catalog.entries || {}).length,
    modules: countCatalogModules(catalog),
    icons: countCatalogIcons(catalog.icons || {}),
    warnings: (catalog.diagnostics || []).filter((item) => item.severity === 'warning').length,
    durationMs,
    cssBytes: cssSize.bytes,
    cssFiles: cssFiles.length,
    gzipBytes: cssSize.gzipBytes,
  }
}

function summarizeTarget(target, samples) {
  const durations = samples.map((sample) => sample.durationMs).sort((left, right) => left - right)
  const latest = samples.at(-1)

  return {
    target: target.name,
    mode: target.mode,
    entries: latest.entries,
    modules: latest.modules,
    icons: latest.icons,
    warnings: latest.warnings,
    cssFiles: latest.cssFiles,
    cssBytes: latest.cssBytes,
    gzipBytes: latest.gzipBytes,
    medianMs: percentile(durations, 0.5),
    minMs: durations[0],
    maxMs: durations.at(-1),
  }
}

function readManifest(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

function countCatalogModules(catalog) {
  return new Set(
    Object.values(catalog.entries || {}).flatMap((entry) => entry.modules || []),
  ).size
}

function countCatalogIcons(icons) {
  return Object.values(icons).reduce((sum, names) => sum + names.length, 0)
}

function getCSSSize(cwd, manifest, cssFiles) {
  return cssFiles.reduce((sum, file) => {
    const filePath = resolve(dirname(resolve(cwd, manifest)), file)
    if (!existsSync(filePath)) {
      return sum
    }

    const css = readFileSync(filePath)

    return {
      bytes: sum.bytes + statSync(filePath).size,
      gzipBytes: sum.gzipBytes + gzipSync(css).length,
    }
  }, {
    bytes: 0,
    gzipBytes: 0,
  })
}

function getManifestFiles(manifest) {
  if (manifest.mode === 'page') {
    return unique([
      ...manifest.global || [],
      ...Object.values(manifest.pages || {}).flat(),
      ...getAllowlistFiles(manifest),
    ].map((file) => file.file))
  }

  if (manifest.files) {
    return unique([
      ...Object.values(manifest.files),
      ...getAllowlistFiles(manifest),
    ].map((file) => file.file))
  }

  return manifest.file ? [manifest.file] : []
}

function getAllowlistFiles(manifest) {
  return Object.values(manifest.allowlist?.files || {}).flat()
}

function unique(values) {
  return [...new Set(values.filter(Boolean))]
}

function percentile(sortedValues, ratio) {
  if (sortedValues.length === 0) {
    return 0
  }

  const index = Math.floor((sortedValues.length - 1) * ratio)
  return sortedValues[index]
}

function readPositiveInteger(name, fallback) {
  const value = Number(process.env[name])

  return Number.isInteger(value) && value > 0 ? value : fallback
}

function printSummary(samples) {
  process.stdout.write([
    `Runs: ${runs}`,
    `Warmups: ${warmups}`,
    '',
    '| Target | Mode | Entries | Catalog modules | Icons | Warnings | CSS files | CSS bytes | Gzip bytes | Median | Min | Max |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...samples.map((sample) => [
      `| ${sample.target}`,
      sample.mode,
      sample.entries,
      sample.modules,
      sample.icons,
      sample.warnings,
      sample.cssFiles,
      sample.cssBytes,
      sample.gzipBytes,
      formatMs(sample.medianMs),
      formatMs(sample.minMs),
      `${formatMs(sample.maxMs)} |`,
    ].join(' | ')),
  ].join('\n'))
  process.stdout.write('\n')
}

function formatMs(value) {
  return `${value.toFixed(2)}ms`
}
