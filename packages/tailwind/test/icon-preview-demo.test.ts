import { readFileSync } from 'node:fs'

import { resolve } from 'pathe'
import { describe, expect, it } from 'vitest'

import {
  generateIconPreviewDemo,
  outputDir,
} from '../../../fixtures/icon-preview-demo/generate'

describe('icon preview demo fixture', () => {
  it('generates local, figma, global, and page preview fixtures', async () => {
    const paths = await generateIconPreviewDemo()

    const figmaHtml = readFileSync(paths.figmaPreview, 'utf8')
    const localHtml = readFileSync(paths.localPreview, 'utf8')
    const globalHtml = readFileSync(paths.globalPreview, 'utf8')
    const pageHtml = readFileSync(paths.pagePreview, 'utf8')
    const globalManifest = readFileSync(resolve(outputDir, 'global/manifest.json'), 'utf8')
    const pageManifest = readFileSync(resolve(outputDir, 'page/manifest.json'), 'utf8')
    const parsedGlobalManifest = JSON.parse(globalManifest)
    const parsedPageManifest = JSON.parse(pageManifest)
    const globalDefaultCSS = readFileSync(resolve(outputDir, 'global', parsedGlobalManifest.files.normal.file), 'utf8')
    const globalAllowlistCSS = readFileSync(resolve(outputDir, 'global', parsedGlobalManifest.allowlist.files['src/app/page.tsx'][0].file), 'utf8')
    const pageDefaultCSS = readFileSync(resolve(outputDir, 'page', parsedPageManifest.pages['src/app/page.tsx'][0].file), 'utf8')
    const pageAllowlistCSS = readFileSync(resolve(outputDir, 'page', parsedPageManifest.allowlist.files['src/app/page.tsx'][0].file), 'utf8')

    expect(localHtml).toContain('Local icon set preview')
    expect(localHtml).toContain('<h2>mdi-light</h2>')
    expect(localHtml).toContain('<h2>logos</h2>')
    expect(localHtml).toContain('Supports color (2)')
    expect(localHtml).toContain('Fixed colors (2)')
    expect(localHtml).toContain('data-copy="icon-[mdi-light--home]"')
    expect(localHtml).toContain('data-copy="icon-mdi-light--home"')
    expect(localHtml).toContain('data-copy="icon-[logos--nextjs-icon]"')
    expect(localHtml).toContain('data-copy="icon-logos--nextjs-icon"')
    expect(localHtml).toContain('data-copy="icon-[logos--vitejs]"')

    expect(figmaHtml).toContain('figma-demo icon preview')
    expect(figmaHtml).toContain('Fixed Figma colors (4)')
    expect(figmaHtml).toContain('data-copy="icon-[figma-demo--alert-triangle]"')
    expect(figmaHtml).toContain('data-copy="icon-figma-demo--alert-triangle"')
    expect(figmaHtml).toContain('data-copy="icon-[figma-demo--logos-angular]"')
    expect(figmaHtml).toContain('data-copy="icon-[figma-demo--logos-nodejs]"')
    expect(figmaHtml).not.toContain('figma-brand-hardcoded-fill')
    expect(figmaHtml).not.toContain('figma-gradient-hardcoded')

    expect(globalHtml).toContain('Iconcat extracted icons')
    expect(globalHtml).toContain('data-copy="icon-[mdi-light--settings]"')
    expect(globalHtml).toContain('data-copy="icon-mdi-light--settings"')
    expect(globalHtml).toContain('hover:icon-[mdi-light--chart-line]')
    expect(globalHtml).toContain('data-copy="icon-[logos--react]"')
    expect(globalHtml).toContain('data-copy="icon-[logos--typescript-icon]"')
    expect(globalHtml).toContain('data-copy="icon-[logos--vue]"')
    expect(globalHtml).toContain('<span class="badge">Allowlisted</span>')
    expect(globalHtml).toContain('src/app/layout.tsx')
    expect(globalHtml).toContain('src/app/settings/page.tsx')
    expect(globalManifest).toContain('"mode": "global"')
    expect(globalManifest).toContain('"priority"')
    expect(globalManifest).toContain('"normal"')
    expect(Object.keys(parsedGlobalManifest.allowlist.icons).sort()).toEqual(['logos:react', 'logos:vue', 'mdi-light:account', 'mdi-light:bell'])
    expect(parsedGlobalManifest.files.normal.file).not.toBe(parsedGlobalManifest.allowlist.files['src/app/page.tsx'][0].file)
    expect(globalDefaultCSS).not.toContain('logos--react')
    expect(globalDefaultCSS).not.toContain('logos--vue')
    expect(globalDefaultCSS).not.toContain('mdi-light--account')
    expect(globalDefaultCSS).not.toContain('mdi-light--bell')
    expect(globalAllowlistCSS).toContain('logos--react')
    expect(globalAllowlistCSS).toContain('logos--vue')
    expect(globalAllowlistCSS).toContain('mdi-light--account')
    expect(globalAllowlistCSS).toContain('mdi-light--bell')

    expect(pageHtml).toContain('Iconcat extracted icons')
    expect(pageHtml).toContain('data-page-filter="/"')
    expect(pageHtml).toContain('data-page-filter="/settings"')
    expect(pageHtml).toContain('data-page-filter="global"')
    expect(pageHtml).toContain('data-copy="icon-[logos--figma]"')
    expect(pageHtml).toContain('data-copy="icon-[logos--typescript-icon]"')
    expect(pageHtml).toContain('data-copy="icon-[logos--vue]"')
    expect(pageHtml).toContain('focus:icon-[logos--figma]')
    expect(pageHtml).toContain('data-pages="/settings"')
    expect(pageHtml).toContain('src/app/settings/page.tsx')
    expect(pageManifest).toContain('"mode": "page"')
    expect(pageManifest).toContain('"src/app/page.tsx"')
    expect(pageManifest).toContain('"src/app/settings/page.tsx"')
    expect(Object.keys(parsedPageManifest.allowlist.icons).sort()).toEqual(['logos:react', 'logos:vue', 'mdi-light:account', 'mdi-light:bell'])
    expect(parsedPageManifest.pages['src/app/page.tsx'][0].file).not.toBe(parsedPageManifest.allowlist.files['src/app/page.tsx'][0].file)
    expect(pageDefaultCSS).not.toContain('logos--react')
    expect(pageDefaultCSS).not.toContain('logos--vue')
    expect(pageDefaultCSS).not.toContain('mdi-light--account')
    expect(pageDefaultCSS).not.toContain('mdi-light--bell')
    expect(pageAllowlistCSS).toContain('logos--react')
    expect(pageAllowlistCSS).toContain('logos--vue')
    expect(pageAllowlistCSS).toContain('mdi-light--account')
    expect(pageAllowlistCSS).toContain('mdi-light--bell')

    const localIconIds = new Set(extractPreviewIds(localHtml))
    const figmaIconIds = new Set(extractPreviewIds(figmaHtml))
    const extractedIconIds = new Set(extractPreviewIds(globalHtml))
    expect(intersect(localIconIds, figmaIconIds)).toEqual([])
    expect(intersect(localIconIds, extractedIconIds)).toEqual([])
    expect(intersect(figmaIconIds, extractedIconIds)).toEqual([])
  })
})

function extractPreviewIds(html: string) {
  return [...html.matchAll(/data-search="([^"]+)"/g)]
    .map((match) => match[1].split(' ')[1])
}

function intersect(left: Set<string>, right: Set<string>) {
  return [...left].filter((value) => right.has(value)).sort()
}
