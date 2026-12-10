import { createRequire } from 'node:module'
import process from 'node:process'
import { format } from 'node:util'

import { IconSet } from '@iconify/tools'
import { dirname, resolve } from 'pathe'

import type { IconifyJSON } from '@iconify/types'

import { writeIconifyJSONs } from '../../../packages/tailwind/src/extensions/figma-icon-sets/write'

export const outputDir = dirname(new URL(import.meta.url).pathname)

const require = createRequire(import.meta.url)
const mdiLightIconSet = require('@iconify-json/mdi-light/icons.json') as IconifyJSON
const logosIconSet = require('@iconify-json/logos/icons.json') as IconifyJSON

const iconSet = new IconSet({
  prefix: 'figma-demo',
  lastModified: 1_700_000_000,
  icons: {
    'alert-triangle': cloneMdiLightIcon('alert'),
    'calendar-add': cloneMdiLightIcon('calendar'),
    'chevron-left': cloneMdiLightIcon('chevron-left'),
    'copy-document': cloneMdiLightIcon('file-multiple'),
    'dashboard-grid': cloneMdiLightIcon('grid'),
    'figma-node-selected-state-extra-long-name': cloneMdiLightIcon('crop-free'),
    'logos-angular': cloneLogoIcon('angular-icon'),
    'logos-nodejs': cloneLogoIcon('nodejs-icon'),
    'logos-pnpm': cloneLogoIcon('pnpm'),
    'logos-svelte': cloneLogoIcon('svelte-icon'),
    'loading-spinner': cloneMdiLightIcon('loading'),
    'play-circle': cloneMdiLightIcon('play'),
    'search-small': cloneMdiLightIcon('magnify-plus'),
    'settings-sliders': cloneMdiLightIcon('settings'),
    'star-filled': cloneMdiLightIcon('star'),
    'video-camera': cloneMdiLightIcon('camera'),
  },
})

export function generateFigmaIconPreviewDemo() {
  writeIconifyJSONs([iconSet], {
    mode: 'full-update',
    outputDir,
  })

  return resolve(outputDir, 'figma-demo/icons.json')
}

function cloneMdiLightIcon(name: string) {
  return cloneIcon(mdiLightIconSet, name)
}

function cloneLogoIcon(name: string) {
  return cloneIcon(logosIconSet, name)
}

function cloneIcon(iconSet: IconifyJSON, name: string) {
  const icon = iconSet.icons[name]

  if (!icon) {
    throw new Error(`Cannot find ${iconSet.prefix}:${name} in Iconify JSON.`)
  }

  return {
    ...icon,
    height: icon.height || iconSet.height || 24,
    width: icon.width || iconSet.width || 24,
  }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  process.stdout.write(format('Generated %s\n', generateFigmaIconPreviewDemo()))
}
