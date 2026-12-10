import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import process from 'node:process'
import { format } from 'node:util'

import { dirname, resolve } from 'pathe'

import type { IconcatCatalog } from '@iconcat/core'
import type { IconifyJSON } from '@iconify/types'

import { createIconcatCSSArtifact } from '../../packages/tailwind/src/catalog-css'
import { generateFigmaIconPreviewDemo } from './figma/generate'

export const outputDir = dirname(new URL(import.meta.url).pathname)

const require = createRequire(import.meta.url)
const mdiLightIconSet = require('@iconify-json/mdi-light/icons.json') as IconifyJSON
const logosIconSet = require('@iconify-json/logos/icons.json') as IconifyJSON

const extractedMdiLightIcons = ['chart-line', 'settings', 'layers', 'account', 'bell'] as const
const extractedLogosIcons = ['figma', 'react', 'vue', 'typescript-icon'] as const
const localMdiLightIcons = ['home', 'star'] as const
const localLogosIcons = ['nextjs-icon', 'vitejs'] as const

const iconSets = {
  'mdi-light': pickIconSet(mdiLightIconSet, extractedMdiLightIcons),
  'logos': pickIconSet(logosIconSet, extractedLogosIcons),
}

const globalCatalog: IconcatCatalog = {
  version: 1,
  icons: {
    'mdi-light': [...extractedMdiLightIcons],
    'logos': [...extractedLogosIcons],
  },
  entries: {
    'src/app/layout.tsx': {
      classNames: {
        'mdi-light:settings': ['icon-[mdi-light--settings]'],
      },
      priority: true,
      icons: {
        'mdi-light': ['settings'],
      },
    },
    'src/app/page.tsx': {
      allowlistIcons: {
        'mdi-light': ['account', 'bell'],
        'logos': ['react', 'vue'],
      },
      classNames: {
        'mdi-light:chart-line': ['hover:icon-[mdi-light--chart-line]'],
      },
      icons: {
        'mdi-light': ['chart-line'],
        'logos': ['react', 'vue'],
      },
    },
    'src/app/settings/page.tsx': {
      classNames: {
        'logos:figma': ['focus:icon-[logos--figma]'],
        'logos:typescript-icon': ['icon-[logos--typescript-icon]'],
        'mdi-light:layers': ['icon-mdi-light--layers'],
      },
      icons: {
        'mdi-light': ['layers'],
        'logos': ['figma', 'typescript-icon'],
      },
    },
  },
}

const pageCatalog: IconcatCatalog = {
  version: 1,
  icons: {
    'mdi-light': [...extractedMdiLightIcons],
    'logos': [...extractedLogosIcons],
  },
  entries: {
    'src/app/layout.tsx': {
      classNames: {
        'mdi-light:settings': ['icon-[mdi-light--settings]'],
      },
      scope: 'global',
      icons: {
        'mdi-light': ['settings'],
      },
    },
    'src/app/page.tsx': {
      allowlistIcons: {
        'mdi-light': ['account', 'bell'],
        'logos': ['react', 'vue'],
      },
      classNames: {
        'mdi-light:chart-line': ['hover:icon-[mdi-light--chart-line]'],
        'mdi-light:settings': ['icon-[mdi-light--settings]'],
      },
      icons: {
        'mdi-light': ['chart-line', 'settings'],
        'logos': ['react', 'vue'],
      },
    },
    'src/app/settings/page.tsx': {
      classNames: {
        'logos:figma': ['focus:icon-[logos--figma]'],
        'logos:typescript-icon': ['icon-[logos--typescript-icon]'],
        'mdi-light:layers': ['icon-mdi-light--layers'],
        'mdi-light:settings': ['icon-[mdi-light--settings]'],
      },
      icons: {
        'mdi-light': ['layers', 'settings'],
        'logos': ['figma', 'typescript-icon'],
      },
    },
  },
}

export async function generateIconPreviewDemo() {
  rmSync(resolve(outputDir, 'local'), { recursive: true, force: true })
  rmSync(resolve(outputDir, 'global'), { recursive: true, force: true })
  rmSync(resolve(outputDir, 'page'), { recursive: true, force: true })

  const figmaJson = generateFigmaIconPreviewDemo()

  writeLocalJsonFixture()

  await createIconcatCSSArtifact({
    artifactMode: 'global',
    output: 'global/iconcat.[hash].css',
    manifest: 'global/manifest.json',
    iconSets,
    publicPath: '/assets',
  }).write({
    cwd: outputDir,
    catalog: globalCatalog,
  })
  writeCatalogFixture('global/catalog.json', globalCatalog)

  await createIconcatCSSArtifact({
    artifactMode: 'page',
    output: 'page/iconcat.[hash].css',
    manifest: 'page/manifest.json',
    iconSets,
    publicPath: '/assets',
  }).write({
    cwd: outputDir,
    catalog: pageCatalog,
  })
  writeCatalogFixture('page/catalog.json', pageCatalog)

  return {
    figmaJson,
    globalCatalog: resolve(outputDir, 'global/catalog.json'),
    localJson: resolve(outputDir, 'local/icons.json'),
    pageCatalog: resolve(outputDir, 'page/catalog.json'),
  }
}

function writeCatalogFixture(path: string, catalog: IconcatCatalog) {
  writeFileSync(resolve(outputDir, path), `${JSON.stringify(catalog, null, 2)}\n`)
}

function writeLocalJsonFixture() {
  mkdirSync(resolve(outputDir, 'local'), { recursive: true })

  const localJson: IconifyJSON = {
    prefix: 'local-demo-json',
    height: 24,
    width: 24,
    icons: {
      'home': cloneIcon(mdiLightIconSet, 'home'),
      'star': cloneIcon(mdiLightIconSet, 'star'),
      'nextjs-icon': cloneIcon(logosIconSet, 'nextjs-icon'),
      'vitejs': cloneIcon(logosIconSet, 'vitejs'),
    },
  }

  rmSync(resolve(outputDir, 'local/icons.json'), { force: true })
  writeFileSync(resolve(outputDir, 'local/icons.json'), `${JSON.stringify(localJson, null, 2)}\n`)
}

function cloneIcon(iconSet: IconifyJSON, name: string) {
  const icon = iconSet.icons[name]

  if (!icon) {
    throw new Error(`Cannot find ${iconSet.prefix}:${name} in Iconify JSON.`)
  }

  return {
    ...icon,
    height: icon.height || iconSet.height,
    width: icon.width || iconSet.width,
  }
}

function pickIconSet(iconSet: IconifyJSON, names: readonly string[]): IconifyJSON {
  return {
    ...iconSet,
    icons: Object.fromEntries(
      names.map((name) => {
        const icon = iconSet.icons[name]

        if (!icon) {
          throw new Error(`Cannot find ${iconSet.prefix}:${name} in Iconify JSON.`)
        }

        return [name, icon]
      }),
    ),
  }
}

async function main() {
  const paths = await generateIconPreviewDemo()
  process.stdout.write(format('Generated %o\n', paths))
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  main().catch((error: unknown) => {
    console.error(error)
    process.exitCode = 1
  })
}
