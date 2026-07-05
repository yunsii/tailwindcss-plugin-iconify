import type { IconsOptions } from './options'

export interface IconcatTailwindPluginMetadata {
  kind: 'icons'
  options: IconsOptions
}

export const ICONCAT_TAILWIND_PLUGIN
  = Symbol.for('iconcat.tailwind.plugin')

export function attachIconcatTailwindPluginMetadata<T extends object>(
  plugin: T,
  metadata: IconcatTailwindPluginMetadata,
): T {
  Object.defineProperty(plugin, ICONCAT_TAILWIND_PLUGIN, {
    configurable: false,
    enumerable: false,
    value: metadata,
  })
  return plugin
}

export function getIconcatTailwindPluginMetadata(
  value: unknown,
): IconcatTailwindPluginMetadata | undefined {
  return isObject(value)
    ? (value as Record<symbol, IconcatTailwindPluginMetadata>)[ICONCAT_TAILWIND_PLUGIN]
    : undefined
}

function isObject(value: unknown): value is object {
  return !!value && typeof value === 'object'
}
