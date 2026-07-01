import { icons, staticIcons } from '@iconcat/tailwind'

import type { IconsOptions, StaticIconsOptions } from '@iconcat/tailwind'

export * from '@iconcat/tailwind'

export interface CommonIconifyPluginOptions
  extends Omit<IconsOptions, 'prefix' | 'static' | 'overrideOnly'> {}

export interface DynamicIconifyPluginOptions
  extends Omit<IconsOptions, 'static'> {
  preprocessSets?: IconsOptions['static']
}

export interface CleanIconifyPluginOptions extends StaticIconsOptions {}

export type AddDynamicIconSelectorsOptions = DynamicIconifyPluginOptions
export type AddCleanIconSelectorsOptions = CleanIconifyPluginOptions

export function addDynamicIconSelectors(
  options: DynamicIconifyPluginOptions = {},
) {
  const { preprocessSets, ...tailwindOptions } = options

  return icons({
    ...tailwindOptions,
    static: preprocessSets,
  })
}

export function addCleanIconSelectors(
  iconNames: string[] | string,
  options?: CleanIconifyPluginOptions,
) {
  return staticIcons(iconNames, options)
}
