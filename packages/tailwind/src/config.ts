import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import process from 'node:process'

import type { IconifyJSON } from '@iconify/types'
import type { IconCSSIconSetOptions } from '@iconify/utils/lib/css/types'

import { loadIconSet } from './loader'
import {
  getIconcatTailwindPluginMetadata,
} from './metadata'

import type { IconifyPluginLoaderOptions } from './loader'
import type {
  IconcatTailwindRenderOptions,
  IconsOptions,
  StaticIconsOptions,
} from './options'

const packageRequire = createRequire(import.meta.url)
const TAILWIND_NODE_PACKAGE = '@tailwindcss/node'
const DEFAULT_TAILWIND_CONFIG_FILES = [
  './tailwind.config.js',
  './tailwind.config.cjs',
  './tailwind.config.mjs',
  './tailwind.config.ts',
  './tailwind.config.cts',
  './tailwind.config.mts',
]

export interface IconcatTailwindIconsConfig extends IconifyPluginLoaderOptions {
  /** Class prefix used by the Tailwind icon plugin. */
  prefix?: string

  /** Export static icon class names such as `icon-mdi--home`. */
  static?: string[] | Record<string, string[] | '*'>

  /** Disable broad string literal icon extraction for Iconcat. */
  stringLiterals?: boolean

  /** Disable `defineIconcatIcons()` extraction for Iconcat. */
  iconcatDefinitions?: boolean
}

export interface IconcatTailwindIconsPreset {
  tailwind: IconsOptions
  extractor: IconcatTailwindExtractorOptions
  css: StaticIconsOptions & IconcatTailwindRenderOptions
}

export interface IconcatTailwindConfigResult {
  content: string[]
  icons?: IconcatTailwindIconsPreset
}

export interface FromTailwindConfigOptions {
  /** Base directory used when loading Tailwind configuration files. */
  cwd?: string
  /** CSS entry used by Tailwind v4 CSS-first projects. */
  css?: string
  /** Temporary environment overrides while Tailwind configuration is loaded. */
  env?: Record<string, string | undefined>
}

export interface IconcatTailwindExtractorOptions {
  classPrefixes: string[]
  iconSets?: Record<string, IconcatTailwindExtractorIconSet>
  iconcatDefinitions?: boolean
  stringLiterals?: boolean
}

export type IconcatTailwindExtractorIconSet
  = | true
    | string[]
    | {
      aliases?: Record<string, unknown>
      icons?: Record<string, unknown>
    }

export function defineIconcatTailwindIcons(
  config: IconcatTailwindIconsConfig = {},
): IconcatTailwindIconsPreset {
  const {
    iconcatDefinitions,
    stringLiterals,
    static: staticIcons,
    ...sharedOptions
  } = config
  const prefix = config.prefix || 'icon'

  return {
    tailwind: {
      ...sharedOptions,
      static: staticIcons,
    },
    extractor: {
      classPrefixes: [prefix],
      iconSets: createExtractorIconSets(config),
      ...(iconcatDefinitions === undefined ? {} : { iconcatDefinitions }),
      ...(stringLiterals === undefined ? {} : { stringLiterals }),
    },
    css: {
      ...sharedOptions,
    } satisfies StaticIconsOptions,
  }
}

export function fromTailwindConfigSync(
  configOrPath?: TailwindConfigInput | FromTailwindConfigOptions,
  options: FromTailwindConfigOptions = {},
): IconcatTailwindConfigResult {
  const args = normalizeTailwindConfigArgs(configOrPath, options)
  return withProcessEnv(args.options.env, () => {
    const input = args.configOrPath ?? findDefaultTailwindConfigPath(args.options, true)
    const loaded = typeof input === 'string'
      ? loadTailwindConfigSync(input, args.options)
      : {
          config: input,
          configFile: undefined,
          cwd: args.options.cwd || process.cwd(),
        }

    return createIconcatTailwindConfigResult(loaded.config, {
      configFile: loaded.configFile,
      cwd: loaded.cwd,
    })
  })
}

export async function fromTailwindConfig(
  configOrPath?: TailwindConfigInput | FromTailwindConfigOptions,
  options: FromTailwindConfigOptions = {},
): Promise<IconcatTailwindConfigResult> {
  const args = normalizeTailwindConfigArgs(configOrPath, options)
  return withProcessEnv(args.options.env, async () => {
    const configResult = args.configOrPath || !args.options.css
      ? fromTailwindConfigSync(args.configOrPath, {
          ...args.options,
          env: undefined,
        })
      : createOptionalDefaultTailwindConfigResult({
          ...args.options,
          env: undefined,
        })

    if (args.options.css) {
      const v4Result = await fromTailwindCss(args.options.css, args.options)
      if (v4Result?.content.length) {
        // The main CSS is compiled by Tailwind v4, so a v3 config must not
        // render the icon CSS.
        return {
          ...withoutTailwindRenderTarget(configResult),
          content: v4Result.content,
        }
      }
    }

    return configResult
  })
}

function normalizeTailwindConfigArgs(
  configOrPath: TailwindConfigInput | FromTailwindConfigOptions | undefined,
  options: FromTailwindConfigOptions,
) {
  if (isFromTailwindConfigOptions(configOrPath)) {
    return {
      configOrPath: undefined,
      options: {
        ...configOrPath,
        ...options,
        env: {
          ...configOrPath.env,
          ...options.env,
        },
      },
    }
  }

  return {
    configOrPath,
    options,
  }
}

function isFromTailwindConfigOptions(
  value: TailwindConfigInput | FromTailwindConfigOptions | undefined,
): value is FromTailwindConfigOptions {
  return isObject(value)
    && !('content' in value)
    && !('plugins' in value)
    && ('cwd' in value || 'css' in value || 'env' in value)
}

function withProcessEnv<T>(
  env: Record<string, string | undefined> | undefined,
  callback: () => T,
): T {
  if (!env || Object.keys(env).length === 0) {
    return callback()
  }

  const previous = new Map<string, string | undefined>()
  for (const [key, value] of Object.entries(env)) {
    previous.set(key, process.env[key])
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }

  const restore = () => {
    for (const [key, value] of previous) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  }

  try {
    const result = callback()
    if (isPromiseLike(result)) {
      return result.finally(restore) as T
    }
    restore()
    return result
  } catch (error) {
    restore()
    throw error
  }
}

function isPromiseLike<T>(value: T | Promise<T>): value is Promise<T> {
  return isObject(value) && typeof (value as Promise<T>).finally === 'function'
}

type TailwindConfigInput = string | TailwindConfigLike

interface TailwindConfigLike {
  content?: TailwindContentConfig
  plugins?: unknown[]
}

type TailwindContentConfig
  = | string[]
    | {
      files?: string[]
      relative?: boolean
    }

async function fromTailwindCss(
  cssFile: string,
  options: FromTailwindConfigOptions,
): Promise<IconcatTailwindConfigResult> {
  const tailwindNode = await importTailwindNode()
  const cwd = options.cwd || process.cwd()
  const filename = resolve(cwd, cssFile)
  const css = await readFile(filename, 'utf8')
  const compiled = await tailwindNode.compile(css, {
    base: dirname(filename),
    from: filename,
    onDependency() {},
  })

  return {
    content: [
      ...compiled.sources.map((source: TailwindSource) =>
        source.negated
          ? `!${source.pattern}`
          : source.pattern,
      ),
    ],
  }
}

interface TailwindSource {
  pattern: string
  negated: boolean
}

interface TailwindNodeApi {
  compile: (
    css: string,
    options: {
      base: string
      from?: string
      onDependency: (path: string) => void
    },
  ) => Promise<{
    sources: TailwindSource[]
  }>
}

function importTailwindNode(): Promise<TailwindNodeApi> {
  return import(TAILWIND_NODE_PACKAGE).then((mod) => mod as TailwindNodeApi)
}

function loadTailwindConfigSync(
  configPath: string,
  options: FromTailwindConfigOptions,
): {
  config: TailwindConfigLike
  configFile: string
  cwd: string
} {
  const cwd = options.cwd || process.cwd()
  const configFile = resolve(cwd, configPath)
  const localRequire = createRequire(`${configFile}.js`)
  const loadConfig = requireFrom(
    localRequire,
    'tailwindcss/loadConfig',
  ) as (path: string) => TailwindConfigLike

  return {
    config: loadConfig(configFile),
    configFile,
    cwd,
  }
}

function createOptionalDefaultTailwindConfigResult(
  options: FromTailwindConfigOptions,
) {
  const configPath = findDefaultTailwindConfigPath(options, false)
  return configPath
    ? fromTailwindConfigSync(configPath, options)
    : { content: [] }
}

function findDefaultTailwindConfigPath(
  options: FromTailwindConfigOptions,
  required: true,
): string
function findDefaultTailwindConfigPath(
  options: FromTailwindConfigOptions,
  required: false,
): string | undefined
function findDefaultTailwindConfigPath(
  options: FromTailwindConfigOptions = {},
  required: boolean,
) {
  const cwd = options.cwd || process.cwd()
  const configPath = resolveTailwindDefaultConfigPath(cwd)
    || findFallbackDefaultTailwindConfigPath(cwd)
  if (!configPath && !required) {
    return undefined
  }
  if (!configPath) {
    throw new Error(
      `Could not find Tailwind config in ${cwd}. Pass a config path to fromTailwindConfigSync().`,
    )
  }
  return configPath
}

function resolveTailwindDefaultConfigPath(cwd: string): string | undefined {
  const localRequire = createRequire(`${resolve(cwd, 'tailwind.config.js')}.js`)
  const previousCwd = process.cwd()

  try {
    const resolver = requireFrom(
      localRequire,
      'tailwindcss/lib/util/resolveConfigPath',
    ) as {
      resolveDefaultConfigPath?: () => string | null
    }

    process.chdir(cwd)
    return resolver.resolveDefaultConfigPath?.() || undefined
  } catch {
    return undefined
  } finally {
    process.chdir(previousCwd)
  }
}

function findFallbackDefaultTailwindConfigPath(cwd: string) {
  return DEFAULT_TAILWIND_CONFIG_FILES
    .map((file) => resolve(cwd, file))
    .find((file) => existsSync(file))
}

function requireFrom(
  localRequire: NodeRequire,
  id: string,
) {
  try {
    return localRequire(id)
  } catch {
    return packageRequire(id)
  }
}

function createIconcatTailwindConfigResult(
  config: TailwindConfigLike,
  context: TailwindConfigContext = {},
): IconcatTailwindConfigResult {
  const metadata = findIconcatTailwindPluginMetadata(config.plugins || [])

  return {
    content: resolveTailwindContent(config, context),
    ...(metadata
      ? {
          icons: withTailwindRenderTarget(
            defineIconcatTailwindIcons(metadata.options),
            config,
            context,
          ),
        }
      : {}),
  }
}

/**
 * Render catalog CSS with the same Tailwind v3 config, so recorded class names
 * such as `icon-mdi--home` or `before:icon-[mdi--home]` get the same
 * selectors as the project's main CSS.
 */
function withTailwindRenderTarget(
  preset: IconcatTailwindIconsPreset,
  config: TailwindConfigLike,
  context: TailwindConfigContext,
): IconcatTailwindIconsPreset {
  return {
    ...preset,
    css: {
      ...preset.css,
      tailwind: {
        config,
        cwd: context.configFile ? dirname(context.configFile) : context.cwd,
      },
    },
  }
}

function withoutTailwindRenderTarget(
  result: IconcatTailwindConfigResult,
): IconcatTailwindConfigResult {
  if (!result.icons?.css.tailwind) {
    return result
  }

  const { tailwind: _tailwind, ...css } = result.icons.css
  return {
    ...result,
    icons: {
      ...result.icons,
      css,
    },
  }
}

interface TailwindConfigContext {
  configFile?: string
  cwd?: string
}

function resolveTailwindContent(
  config: TailwindConfigLike,
  context: TailwindConfigContext,
) {
  return resolveTailwindCandidatePatterns(config, context)
    || normalizeTailwindContent(config.content)
}

function normalizeTailwindContent(content: TailwindContentConfig | undefined) {
  if (!content) {
    return []
  }
  if (Array.isArray(content)) {
    return content
  }
  return content.files || []
}

function resolveTailwindCandidatePatterns(
  config: TailwindConfigLike,
  context: TailwindConfigContext,
) {
  const cwd = context.cwd || process.cwd()
  const localRequire = createRequire(`${resolve(cwd, 'tailwind.config.js')}.js`)
  const previousCwd = process.cwd()

  try {
    const resolveConfig = requireFrom(
      localRequire,
      'tailwindcss/resolveConfig',
    ) as (config: TailwindConfigLike) => TailwindResolvedConfigLike
    const { parseCandidateFiles } = requireFrom(
      localRequire,
      'tailwindcss/lib/lib/content',
    ) as {
      parseCandidateFiles?: (
        context: TailwindContentContext,
        config: TailwindResolvedConfigLike,
      ) => TailwindContentPath[]
    }

    if (!parseCandidateFiles) {
      return undefined
    }

    process.chdir(cwd)
    const resolvedConfig = resolveConfig(config)
    return parseCandidateFiles({
      tailwindConfig: resolvedConfig,
      userConfigPath: context.configFile,
    }, resolvedConfig).map((contentPath) =>
      normalizeTailwindCandidatePattern(contentPath.pattern, cwd),
    )
  } catch {
    return undefined
  } finally {
    process.chdir(previousCwd)
  }
}

interface TailwindResolvedConfigLike {
  content: {
    files: unknown[]
    relative?: boolean
  }
}

interface TailwindContentContext {
  tailwindConfig: TailwindResolvedConfigLike
  userConfigPath?: string
}

interface TailwindContentPath {
  pattern: string
}

function normalizeTailwindCandidatePattern(pattern: string, cwd: string) {
  const negated = pattern.startsWith('!')
  const value = negated ? pattern.slice(1) : pattern
  const normalized = isAbsolute(value)
    ? relative(cwd, value) || '.'
    : value

  return negated ? `!${normalized}` : normalized
}

function findIconcatTailwindPluginMetadata(plugins: unknown[]) {
  for (const item of plugins) {
    const metadata = getIconcatTailwindPluginMetadata(item)
    if (metadata) {
      return metadata
    }
  }
}

function isObject(value: unknown): value is object {
  return !!value && typeof value === 'object'
}

function createExtractorIconSets(
  config: IconcatTailwindIconsConfig,
): Record<string, IconcatTailwindExtractorIconSet> | undefined {
  const iconSets: Record<string, IconcatTailwindExtractorIconSet> = {}

  for (const prefix of Object.keys(config.iconSets || {})) {
    const iconSet = loadIconSet(prefix, config)
    if (iconSet) {
      iconSets[prefix] = toExtractorIconSet(iconSet)
    }
  }

  for (const [prefix, names] of Object.entries(
    normalizeStaticIcons(config.static),
  )) {
    iconSets[prefix] = names === '*' ? true : names
  }

  return Object.keys(iconSets).length ? iconSets : undefined
}

function normalizeStaticIcons(
  staticIcons: IconcatTailwindIconsConfig['static'],
) {
  if (!staticIcons) {
    return {}
  }

  if (Array.isArray(staticIcons)) {
    return Object.fromEntries(staticIcons.map((prefix) => [prefix, '*']))
  }

  return staticIcons
}

function toExtractorIconSet(
  iconSet: IconifyJSON,
): IconcatTailwindExtractorIconSet {
  return {
    ...(iconSet.aliases ? { aliases: iconSet.aliases } : {}),
    icons: iconSet.icons,
  }
}

export type { IconCSSIconSetOptions }
