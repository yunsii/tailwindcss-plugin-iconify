import { getIconsCSSData } from '@iconify/utils/lib/css/icons'

import type { IconifyJSON } from '@iconify/types'
import type { IconCSSMode } from '@iconify/utils/lib/css/types'

import type { StaticIconsOptions } from './options'

export function detectIconCSSMode(
  iconSet: IconifyJSON,
  name: string,
  options: StaticIconsOptions = {},
): IconCSSMode | undefined {
  const cssData = getIconsCSSData(iconSet, [name], options)
  const commonRules = cssData.common?.rules || cssData.css[0]?.rules
  if (!commonRules) {
    return undefined
  }

  return commonRules['background-color'] === 'currentColor'
    || commonRules['mask-image']
    || commonRules['-webkit-mask-image']
    ? 'mask'
    : 'background'
}
