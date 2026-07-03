import { mkdir, readFile, writeFile } from 'node:fs/promises'
import process from 'node:process'

import { resolveNextAppRouterAncestorEntries } from '@iconcat/adapter-utils/next-app-router'
import {
  defineIconcatCatalog,
  mergeCatalogIcons,
  normalizeCatalogIcons,
  normalizeIconClassNames,
} from '@iconcat/core'
import fg from 'fast-glob'
import { dirname, resolve } from 'pathe'

import type { IconcatDiagnostic, IconcatIconClassNames } from '@iconcat/core'

import { getContentHash } from './cache'
import { createEsbuildBundler } from './esbuild'
import { extractSourceIcons } from './source'

import type {
  EntryIconUsage,
  ExtractIconCatalogResult,
  IconcatBundleCacheInput,
  IconcatConfig,
  IconcatConfigEntry,
  IconcatEntryScope,
  IconcatModule,
  IconcatModuleCacheInput,
  IconcatPreset,
  ModuleIconUsage,
  WriteIconCatalogResult,
} from './config'

export async function extractIconCatalog(
  config: IconcatConfig = {},
): Promise<ExtractIconCatalogResult> {
  const cwd = resolve(config.cwd || process.cwd())
  const presets = config.presets || []
  const resolvedEntries = await resolveEntries(cwd, config.entries || [], presets)
  const contentEntries = await resolveContentEntries(cwd, config.content || [])
  const entries = resolvedEntries.entries
  const bundler = config.bundler || createEsbuildBundler()
  const bundleInput: IconcatBundleCacheInput = {
    cwd,
    entries,
    exclude: [],
    bundler: bundler.cacheKey || bundler.name,
  }
  let bundle = await config.cache?.getBundle?.(bundleInput)

  if (!bundle) {
    bundle = await bundler.bundle({ cwd, entries, exclude: [] })
    await config.cache?.setBundle?.(bundleInput, bundle)
  }

  const moduleUsages = new Map<string, ModuleIconUsage>()
  const diagnostics: IconcatDiagnostic[] = []

  await Promise.all(bundle.modules.map(async (mod) => {
    const result = await extractModuleIcons(mod, config)
    moduleUsages.set(mod.file, {
      file: mod.file,
      allowlistIcons: result.allowlistIcons,
      classNames: result.classNames,
      icons: result.icons,
    })
    diagnostics.push(...result.diagnostics)
  }))

  const entryUsages: EntryIconUsage[] = bundle.entries.map((entry) => {
    const priority = resolvedEntries.priorityByFile.get(entry.file) || undefined
    const scope = resolvedEntries.scopeByFile.get(entry.file)
    const icons = mergeCatalogIcons(
      ...entry.modules.map((moduleFile) => moduleUsages.get(moduleFile)?.icons),
    )
    const allowlistIcons = mergeCatalogIcons(
      ...entry.modules.map((moduleFile) => moduleUsages.get(moduleFile)?.allowlistIcons),
    )
    const classNames = mergeIconClassNames(
      ...entry.modules.map((moduleFile) => moduleUsages.get(moduleFile)?.classNames),
    )
    return {
      name: entry.name,
      file: entry.file,
      allowlistIcons,
      classNames,
      icons,
      modules: entry.modules,
      priority,
      scope,
    }
  })
  const contentUsages = await Promise.all(
    contentEntries.map(async (file) => {
      const result = await extractModuleIcons({
        file,
        code: await readFile(resolve(cwd, file), 'utf8'),
      }, config)
      diagnostics.push(...result.diagnostics)
      return {
        name: file,
        file,
        allowlistIcons: result.allowlistIcons,
        classNames: result.classNames,
        icons: result.icons,
        modules: [file],
        priority: undefined,
        scope: 'global' as IconcatEntryScope,
      } satisfies EntryIconUsage
    }),
  )
  const allEntryUsages = [
    ...entryUsages,
    ...contentUsages.filter(
      (contentEntry) => !entryUsages.some((entry) => entry.name === contentEntry.name),
    ),
  ]

  const icons = normalizeCatalogIcons(
    mergeCatalogIcons(...allEntryUsages.map((entry) => entry.icons)),
  )
  const catalogEntries = allEntryUsages.map((entry) => [
    entry.name,
    {
      allowlistIcons: entry.allowlistIcons,
      classNames: entry.classNames,
      icons: entry.icons,
      modules: entry.modules,
      priority: entry.priority,
      scope: entry.scope,
    },
  ])

  const result = {
    catalog: defineIconcatCatalog({
      version: 1,
      icons,
      entries: Object.fromEntries(catalogEntries),
      diagnostics,
    }),
    entries: allEntryUsages,
    modules: Array.from(moduleUsages.values()),
    graph: {
      entries: bundle.entries.map((entry) => ({
        ...entry,
        priority: resolvedEntries.priorityByFile.get(entry.file) || undefined,
        scope: resolvedEntries.scopeByFile.get(entry.file),
      })),
      modules: bundle.modules.map((mod) => mod.file).sort(),
    },
    diagnostics,
  }

  await config.cache?.flush?.()

  return result
}

function mergeIconClassNames(
  ...items: Array<IconcatIconClassNames | undefined>
): IconcatIconClassNames {
  const merged: Record<string, string[]> = Object.create(null)

  for (const item of items) {
    for (const [key, values] of Object.entries(item || {})) {
      ;(merged[key] || (merged[key] = [])).push(...values)
    }
  }

  return normalizeIconClassNames(merged)
}

async function extractModuleIcons(
  mod: IconcatModule,
  config: IconcatConfig,
) {
  const cacheInput = getModuleCacheInput(mod, config.extractors)
  const cached = await config.cache?.getModule?.(cacheInput)

  if (cached) {
    return cached
  }

  const result = extractSourceIcons(mod.code, config.extractors, mod.file)

  await config.cache?.setModule?.(cacheInput, result)

  return result
}

function getModuleCacheInput(
  mod: IconcatModule,
  extractors: IconcatConfig['extractors'],
): IconcatModuleCacheInput {
  return {
    file: mod.file,
    hash: getContentHash(mod.code),
    extractors,
  }
}

export async function writeIconCatalog(
  config: IconcatConfig = {},
): Promise<WriteIconCatalogResult> {
  const result = await extractIconCatalog(config)
  const cwd = resolve(config.cwd || process.cwd())
  const output = config.output || '.iconcat/catalog.json'
  const outputFile = resolve(cwd, output)

  await mkdir(dirname(outputFile), { recursive: true })
  await writeFile(outputFile, `${JSON.stringify(result.catalog, null, 2)}\n`)

  const writeResult = {
    ...result,
    cwd,
    output,
  }

  await Promise.all(
    (config.artifacts || []).map((artifact) => artifact.write(writeResult)),
  )

  return writeResult
}

async function resolveEntries(
  cwd: string,
  explicitEntries: Array<string | IconcatConfigEntry>,
  presets: IconcatPreset[],
) {
  const specs = [
    ...explicitEntries.map((entry) =>
      typeof entry === 'string'
        ? { file: entry, priority: false, scope: 'page' as IconcatEntryScope }
        : entry),
    ...presets.flatMap((preset) =>
      preset.entries.map((entry) => ({ file: entry, priority: false, scope: 'page' as IconcatEntryScope }))),
  ]
  const patterns = specs.map((entry) => entry.file)

  if (!patterns.length) {
    throw new Error('Iconcat requires at least one entry or preset.')
  }

  const priorityByFile = new Map<string, boolean>()
  const scopeByFile = new Map<string, IconcatEntryScope>()
  const matches = await Promise.all(
    specs.map(async (entry) => {
      const files = await fg(entry.file, {
        cwd,
        absolute: false,
        onlyFiles: true,
        ignore: presets.flatMap((preset) => preset.exclude || []),
      })

      files.forEach((file) => {
        priorityByFile.set(file, priorityByFile.get(file) || !!entry.priority)
        if (entry.scope === 'global') {
          scopeByFile.set(file, 'global')
        } else if (!scopeByFile.has(file)) {
          scopeByFile.set(file, 'page')
        }
      })

      return files
    }),
  )
  const entries = [...new Set(matches.flat())].sort()
  const nextPageExtensions = [
    ...new Set(
      presets.flatMap((preset) => preset.next?.pageExtensions || []),
    ),
  ]
  const nextAppAncestorEntries = await resolveNextAppRouterAncestorEntries(entries, {
    cwd,
    pageExtensions: nextPageExtensions.length ? nextPageExtensions : undefined,
  })
  nextAppAncestorEntries.forEach((file) => {
    if (!priorityByFile.has(file)) {
      priorityByFile.set(file, false)
    }
    if (!scopeByFile.has(file)) {
      scopeByFile.set(file, 'page')
    }
  })
  const resolvedEntries = [...new Set([...entries, ...nextAppAncestorEntries])].sort()

  if (!resolvedEntries.length) {
    throw new Error(`Iconcat could not resolve entries from: ${patterns.join(', ')}`)
  }

  return {
    entries: resolvedEntries,
    priorityByFile,
    scopeByFile,
  }
}

async function resolveContentEntries(
  cwd: string,
  content: string[],
) {
  if (!content.length) {
    return []
  }

  return [
    ...new Set(
      await fg(content, {
        cwd,
        absolute: false,
        onlyFiles: true,
      }),
    ),
  ].sort()
}
