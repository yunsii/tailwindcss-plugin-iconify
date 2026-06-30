import type { IconifyJSON } from '@iconify/types'
import type { IconCSSIconSetOptions } from '@iconify/utils/lib/css/types'

import { loadIconSet } from './loader'

import type { IconifyPluginLoaderOptions } from './loader'
import type { IconsOptions, StaticIconsOptions } from './options'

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
  css: StaticIconsOptions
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
