import type { IconcatCatalog, IconcatCatalogIcons } from '@iconcat/core'
import type { IconCSSIconSetOptions } from '@iconify/utils/lib/css/types'

import type { IconifyPluginLoaderOptions } from './loader'

/**
 * Common options
 */
export interface IconcatTailwindCommonOptions
  extends IconifyPluginLoaderOptions {}

/**
 * Options for static class names
 */
export interface StaticIconsOptions
  extends IconcatTailwindCommonOptions,
  IconCSSIconSetOptions {
  /** Class prefix */
  prefix?: string
}

/**
 * Tailwind v3 project used to render catalog CSS from recorded class names.
 */
export interface IconcatTailwindRenderTarget {
  /** Loaded Tailwind config, including `icons()` and custom variants. */
  config: object
  /** Directory used to resolve the project's `tailwindcss`. */
  cwd?: string
}

/**
 * Options for catalog CSS rendered through the project's Tailwind config.
 */
export interface IconcatTailwindRenderOptions {
  /**
   * Render icon CSS with the project's Tailwind v3 config from the class names
   * recorded in the catalog (`icon-mdi--home`, `before:icon-[mdi--home]`, ...),
   * so selectors match the project's main CSS. `fromTailwindConfigSync()` sets
   * it for v3 configs. Without it, each icon gets `icon-mdi--home` and
   * `icon-[mdi--home]` selectors without variants.
   */
  tailwind?: IconcatTailwindRenderTarget
}

/**
 * Options for runtime icon class names
 */
export interface DynamicIconsOptions
  extends IconcatTailwindCommonOptions {
  /** Class prefix */
  prefix?: string

  /** Include icon-specific selectors only */
  overrideOnly?: true
}

/**
 * Options for the main Tailwind icons plugin.
 */
export interface IconsOptions extends DynamicIconsOptions {
  /** Export static icon class names such as `icon-mdi--home`. */
  static?: string[] | Record<string, string[] | '*'>
}

export interface CatalogIconsOptions extends DynamicIconsOptions {}

export type IconCatalogInput
  = | IconcatCatalog
    | IconcatCatalogIcons
