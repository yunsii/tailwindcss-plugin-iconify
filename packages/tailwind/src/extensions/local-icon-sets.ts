import { importDirectorySync } from '@iconify/tools'
import pathe from 'pathe'

import type { IconifyJSON } from '@iconify/types'

import { loadIconifyJsonPath, optimizeIconSet } from '../helpers/icon-set'

import type { PreserveColorsFn } from '../helpers/icon-set'
import type { IconcatIconifyJSON, IconcatIconSetMetadata } from '../loader'

type IconcatLocalIconSetSource = Exclude<IconcatIconSetMetadata['source'], 'iconify'>

export interface GetLocalIconSetsOptions {
  /**
   * if value type is `string`, it will import all icons from the directory
   *
   * ref: https://iconify.design/docs/libraries/tools/import/directory.html
   */
  define: Record<
    string,
    | string
    | {
      /**
       * Import all icons from directory
       *
       * ref: https://iconify.design/docs/libraries/tools/import/directory.html
       */
      path: string
      options?: Parameters<typeof importDirectorySync>[1]
      /** Custom colors should preserved, Do not transform to `currentColor` */
      preserveColors?: PreserveColorsFn
      /** Explicit source metadata written to Iconcat catalog output. */
      source?: IconcatLocalIconSetSource
    }
    | {
      /**
       * Importing Iconify icon set by `IconifyJSON`
       */
      iconifyJsonPath: string
      /** Explicit source metadata written to Iconcat catalog output. */
      source?: IconcatLocalIconSetSource
    }
  >
}

/** ref: https://iconify.design/docs/libraries/tools/import/directory.html */
export function getLocalIconSets(options: GetLocalIconSetsOptions) {
  const { define: iconSetMaps } = options

  return Object.keys(iconSetMaps).reduce((prev, current) => {
    const iconSetConfig = iconSetMaps[current]

    if (
      typeof iconSetConfig !== 'string'
      && 'iconifyJsonPath' in iconSetConfig
    ) {
      const iconSet = loadIconifyJsonPath(iconSetConfig.iconifyJsonPath)

      if (iconSet) {
        return {
          ...prev,
          [current]: withIconcatIconSetMetadata(iconSet.export(), {
            path: pathe.normalize(iconSetConfig.iconifyJsonPath),
            source: iconSetConfig.source || 'local',
          }),
        }
      }
      return prev
    }

    const _path
      = typeof iconSetConfig === 'string' ? iconSetConfig : iconSetConfig.path
    const options
      = typeof iconSetConfig === 'string' ? undefined : iconSetConfig.options
    const preserveColors
      = typeof iconSetConfig === 'string'
        ? undefined
        : iconSetConfig.preserveColors
    const source
      = typeof iconSetConfig === 'string'
        ? 'local'
        : iconSetConfig.source || 'local'

    const customIconSet = importDirectorySync(pathe.normalize(_path), options)

    optimizeIconSet(customIconSet, {
      preserveColors,
    })

    return {
      ...prev,
      [current]: withIconcatIconSetMetadata(customIconSet.export(), {
        path: pathe.normalize(_path),
        source,
      }),
    }
  }, {} as Record<string, IconifyJSON>)
}

function withIconcatIconSetMetadata(
  iconSet: IconifyJSON,
  metadata: NonNullable<IconcatIconifyJSON['__iconcat']>,
): IconcatIconifyJSON {
  return {
    ...iconSet,
    __iconcat: metadata,
  }
}
