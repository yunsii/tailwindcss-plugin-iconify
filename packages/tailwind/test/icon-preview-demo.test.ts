import { readFileSync } from 'node:fs'

import { resolve } from 'pathe'
import { describe, expect, it } from 'vitest'

import {
  generateIconPreviewDemo,
  outputDir,
} from '../../../fixtures/icon-preview-demo/generate'

describe('icon preview demo fixture', () => {
  it('generates local, figma, global, and page catalog fixtures', async () => {
    const paths = await generateIconPreviewDemo()

    const localJson = readJson(paths.localJson)
    const figmaJson = readJson(paths.figmaJson)
    const globalCatalog = readJson(paths.globalCatalog)
    const pageCatalog = readJson(paths.pageCatalog)
    const globalManifest = readJson(resolve(outputDir, 'global/manifest.json'))
    const pageManifest = readJson(resolve(outputDir, 'page/manifest.json'))
    const globalDefaultCSS = readFileSync(resolve(outputDir, 'global', globalManifest.files.normal.file), 'utf8')
    const globalAllowlistCSS = readFileSync(resolve(outputDir, 'global', globalManifest.allowlist.files['src/app/page.tsx'][0].file), 'utf8')
    const pageDefaultCSS = readFileSync(resolve(outputDir, 'page', pageManifest.pages['src/app/page.tsx'][0].file), 'utf8')
    const pageAllowlistCSS = readFileSync(resolve(outputDir, 'page', pageManifest.allowlist.files['src/app/page.tsx'][0].file), 'utf8')

    expect(localJson.prefix).toBe('local-demo-json')
    expect(Object.keys(localJson.icons).sort()).toEqual(['home', 'nextjs-icon', 'star', 'vitejs'])
    expect(figmaJson.prefix).toBe('figma-demo')
    expect(Object.keys(figmaJson.icons)).toContain('alert-triangle')
    expect(Object.keys(figmaJson.icons)).toContain('logos-angular')
    expect(Object.keys(figmaJson.icons)).not.toContain('figma-gradient-hardcoded')

    expect(globalCatalog.icons['mdi-light']).toEqual(['chart-line', 'settings', 'layers', 'account', 'bell'])
    expect(globalCatalog.icons.logos).toEqual(['figma', 'react', 'vue', 'typescript-icon'])
    expect(globalCatalog.entries['src/app/layout.tsx'].priority).toBe(true)
    expect(globalCatalog.entries['src/app/page.tsx'].classNames['mdi-light:chart-line']).toEqual(['hover:icon-[mdi-light--chart-line]'])
    expect(globalCatalog.entries['src/app/settings/page.tsx'].classNames['logos:figma']).toEqual(['focus:icon-[logos--figma]'])

    expect(pageCatalog.entries['src/app/layout.tsx'].scope).toBe('global')
    expect(pageCatalog.entries['src/app/page.tsx'].classNames['mdi-light:settings']).toEqual(['icon-[mdi-light--settings]'])
    expect(pageCatalog.entries['src/app/settings/page.tsx'].classNames['mdi-light:layers']).toEqual(['icon-mdi-light--layers'])

    expect(globalManifest.mode).toBe('global')
    expect(globalManifest.files).toHaveProperty('priority')
    expect(globalManifest.files).toHaveProperty('normal')
    expect(Object.keys(globalManifest.allowlist.icons).sort()).toEqual(['logos:react', 'logos:vue', 'mdi-light:account', 'mdi-light:bell'])
    expect(globalManifest.files.normal.file).not.toBe(globalManifest.allowlist.files['src/app/page.tsx'][0].file)
    expect(globalDefaultCSS).not.toContain('logos--react')
    expect(globalDefaultCSS).not.toContain('logos--vue')
    expect(globalDefaultCSS).not.toContain('mdi-light--account')
    expect(globalDefaultCSS).not.toContain('mdi-light--bell')
    expect(globalAllowlistCSS).toContain('logos--react')
    expect(globalAllowlistCSS).toContain('logos--vue')
    expect(globalAllowlistCSS).toContain('mdi-light--account')
    expect(globalAllowlistCSS).toContain('mdi-light--bell')

    expect(pageManifest.mode).toBe('page')
    expect(pageManifest.pages).toHaveProperty('src/app/page.tsx')
    expect(pageManifest.pages).toHaveProperty('src/app/settings/page.tsx')
    expect(Object.keys(pageManifest.allowlist.icons).sort()).toEqual(['logos:react', 'logos:vue', 'mdi-light:account', 'mdi-light:bell'])
    expect(pageManifest.pages['src/app/page.tsx'][0].file).not.toBe(pageManifest.allowlist.files['src/app/page.tsx'][0].file)
    expect(pageDefaultCSS).not.toContain('logos--react')
    expect(pageDefaultCSS).not.toContain('logos--vue')
    expect(pageDefaultCSS).not.toContain('mdi-light--account')
    expect(pageDefaultCSS).not.toContain('mdi-light--bell')
    expect(pageAllowlistCSS).toContain('logos--react')
    expect(pageAllowlistCSS).toContain('logos--vue')
    expect(pageAllowlistCSS).toContain('mdi-light--account')
    expect(pageAllowlistCSS).toContain('mdi-light--bell')
  })
})

function readJson(path: string) {
  return JSON.parse(readFileSync(path, 'utf8'))
}
