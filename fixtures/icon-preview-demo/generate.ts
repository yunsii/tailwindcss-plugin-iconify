import { rmSync } from 'node:fs'
import process from 'node:process'
import { format } from 'node:util'

import { dirname, resolve } from 'pathe'

import { createIconcatCSSArtifact } from '../../packages/tailwind/src/catalog-css'
import { writeIconPreviewFile } from '../../packages/tailwind/src/helpers/icon-preview'
import { generateFigmaIconPreviewDemo } from './figma/generate'

import type { IconPreviewSet } from '../../packages/tailwind/src/helpers/icon-preview'

export const outputDir = dirname(new URL(import.meta.url).pathname)

const localIconSet: IconPreviewSet = {
  prefix: 'local-demo',
  icons: [
    {
      name: 'brand-badge',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" fill="#0ea5e9" rx="8"/><path fill="#ffffff" d="M9 10h14v4H9z"/><path fill="#f97316" d="M9 16h8v7H9z"/><circle cx="22" cy="21" r="3" fill="#22c55e"/></svg>',
      body: '<rect width="32" height="32" fill="#0ea5e9" rx="8"/><path fill="#ffffff" d="M9 10h14v4H9z"/><path fill="#f97316" d="M9 16h8v7H9z"/><circle cx="22" cy="21" r="3" fill="#22c55e"/>',
    },
    {
      name: 'chart-line',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 18 9 12l4 4 7-10"/><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" d="M4 20h16"/></svg>',
      body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 18 9 12l4 4 7-10"/><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" d="M4 20h16"/>',
    },
    {
      name: 'layer-stack',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/></g></svg>',
      body: '<g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/></g>',
    },
    {
      name: 'palette-fixed',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path fill="#8b5cf6" d="M16 3 29 16 16 29 3 16z"/><path fill="#fef3c7" d="M16 10 22 16 16 22 10 16z"/></svg>',
      body: '<path fill="#8b5cf6" d="M16 3 29 16 16 29 3 16z"/><path fill="#fef3c7" d="M16 10 22 16 16 22 10 16z"/>',
    },
    {
      name: 'settings-gear',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2" d="M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z"/><path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2" d="m4.9 9.7 1.6-2.8 2 .8a7 7 0 0 1 2-1.2L10.8 4h2.4l.3 2.5a7 7 0 0 1 2 1.2l2-.8 1.6 2.8-1.8 1.5a7 7 0 0 1 0 2.3l1.8 1.5-1.6 2.8-2-.8a7 7 0 0 1-2 1.2l-.3 2.5h-2.4l-.3-2.5a7 7 0 0 1-2-1.2l-2 .8-1.6-2.8 1.8-1.5a7 7 0 0 1 0-2.3z"/></svg>',
      body: '<path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2" d="M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z"/><path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2" d="m4.9 9.7 1.6-2.8 2 .8a7 7 0 0 1 2-1.2L10.8 4h2.4l.3 2.5a7 7 0 0 1 2 1.2l2-.8 1.6 2.8-1.8 1.5a7 7 0 0 1 0 2.3l1.8 1.5-1.6 2.8-2-.8a7 7 0 0 1-2 1.2l-.3 2.5h-2.4l-.3-2.5a7 7 0 0 1-2-1.2l-2 .8-1.6-2.8 1.8-1.5a7 7 0 0 1 0-2.3z"/>',
    },
  ],
}

const iconSets = {
  'local-demo': {
    prefix: 'local-demo',
    icons: Object.fromEntries(
      localIconSet.icons.map((icon) => [
        icon.name,
        {
          body: icon.body || '',
          height: icon.svg.includes('width="32"') ? 32 : 24,
          width: icon.svg.includes('width="32"') ? 32 : 24,
        },
      ]),
    ),
  },
}

export async function generateIconPreviewDemo() {
  rmSync(resolve(outputDir, 'local'), { recursive: true, force: true })
  rmSync(resolve(outputDir, 'global'), { recursive: true, force: true })
  rmSync(resolve(outputDir, 'page'), { recursive: true, force: true })

  const figmaPreview = generateFigmaIconPreviewDemo()

  writeIconPreviewFile(
    resolve(outputDir, 'local/icons.html'),
    [localIconSet],
    { title: 'Local icon set preview' },
  )

  await createIconcatCSSArtifact({
    artifactMode: 'global',
    output: 'global/iconcat.[hash].css',
    manifest: 'global/manifest.json',
    iconSets,
    publicPath: '/assets',
  }).write({
    cwd: outputDir,
    catalog: {
      version: 1,
      icons: {
        'local-demo': ['brand-badge', 'chart-line', 'layer-stack', 'palette-fixed', 'settings-gear'],
      },
      entries: {
        'src/app/layout.tsx': {
          classNames: {
            'local-demo:settings-gear': ['icon-[local-demo--settings-gear]'],
          },
          priority: true,
          icons: {
            'local-demo': ['settings-gear'],
          },
        },
        'src/app/page.tsx': {
          allowlistIcons: {
            'local-demo': ['brand-badge'],
          },
          classNames: {
            'local-demo:chart-line': ['hover:icon-[local-demo--chart-line]'],
          },
          icons: {
            'local-demo': ['brand-badge', 'chart-line'],
          },
        },
        'src/app/settings/page.tsx': {
          classNames: {
            'local-demo:layer-stack': ['icon-local-demo--layer-stack'],
            'local-demo:palette-fixed': ['focus:icon-[local-demo--palette-fixed]'],
          },
          icons: {
            'local-demo': ['layer-stack', 'palette-fixed'],
          },
        },
      },
    },
  })

  await createIconcatCSSArtifact({
    artifactMode: 'page',
    output: 'page/iconcat.[hash].css',
    manifest: 'page/manifest.json',
    iconSets,
    publicPath: '/assets',
  }).write({
    cwd: outputDir,
    catalog: {
      version: 1,
      icons: {
        'local-demo': ['brand-badge', 'chart-line', 'layer-stack', 'palette-fixed', 'settings-gear'],
      },
      entries: {
        'src/app/layout.tsx': {
          classNames: {
            'local-demo:settings-gear': ['icon-[local-demo--settings-gear]'],
          },
          scope: 'global',
          icons: {
            'local-demo': ['settings-gear'],
          },
        },
        'src/app/page.tsx': {
          allowlistIcons: {
            'local-demo': ['brand-badge'],
          },
          classNames: {
            'local-demo:chart-line': ['hover:icon-[local-demo--chart-line]'],
            'local-demo:settings-gear': ['icon-[local-demo--settings-gear]'],
          },
          icons: {
            'local-demo': ['brand-badge', 'chart-line', 'settings-gear'],
          },
        },
        'src/app/settings/page.tsx': {
          classNames: {
            'local-demo:layer-stack': ['icon-local-demo--layer-stack'],
            'local-demo:palette-fixed': ['focus:icon-[local-demo--palette-fixed]'],
            'local-demo:settings-gear': ['icon-[local-demo--settings-gear]'],
          },
          icons: {
            'local-demo': ['layer-stack', 'palette-fixed', 'settings-gear'],
          },
        },
      },
    },
  })

  return {
    figmaPreview,
    globalPreview: resolve(outputDir, 'global/icons.html'),
    localPreview: resolve(outputDir, 'local/icons.html'),
    pagePreview: resolve(outputDir, 'page/icons.html'),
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
