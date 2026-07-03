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

    expect(localHtml).toContain('Local icon set preview')
    expect(localHtml).toContain('<h2>local-demo</h2>')
    expect(localHtml).toContain('Supports color (3)')
    expect(localHtml).toContain('Fixed colors (2)')
    expect(localHtml).toContain('data-copy="icon-[local-demo--brand-badge]"')
    expect(localHtml).toContain('data-copy="icon-local-demo--brand-badge"')

    expect(figmaHtml).toContain('figma-demo icon preview')
    expect(figmaHtml).toContain('Fixed Figma colors (2)')
    expect(figmaHtml).toContain('data-copy="icon-[figma-demo--alert-triangle]"')
    expect(figmaHtml).toContain('data-copy="icon-figma-demo--alert-triangle"')

    expect(globalHtml).toContain('Iconcat extracted icons')
    expect(globalHtml).toContain('data-copy="icon-[local-demo--settings-gear]"')
    expect(globalHtml).toContain('data-copy="icon-local-demo--settings-gear"')
    expect(globalHtml).toContain('hover:icon-[local-demo--chart-line]')
    expect(globalHtml).toContain('<span class="badge">Allowlisted</span>')
    expect(globalHtml).toContain('src/app/layout.tsx')
    expect(globalHtml).toContain('src/app/settings/page.tsx')
    expect(globalManifest).toContain('"mode": "global"')
    expect(globalManifest).toContain('"priority"')
    expect(globalManifest).toContain('"normal"')

    expect(pageHtml).toContain('Iconcat extracted icons')
    expect(pageHtml).toContain('data-page-filter="/"')
    expect(pageHtml).toContain('data-page-filter="/settings"')
    expect(pageHtml).toContain('data-page-filter="global"')
    expect(pageHtml).toContain('data-copy="icon-[local-demo--palette-fixed]"')
    expect(pageHtml).toContain('focus:icon-[local-demo--palette-fixed]')
    expect(pageHtml).toContain('data-pages="/settings"')
    expect(pageHtml).toContain('src/app/settings/page.tsx')
    expect(pageManifest).toContain('"mode": "page"')
    expect(pageManifest).toContain('"src/app/page.tsx"')
    expect(pageManifest).toContain('"src/app/settings/page.tsx"')
  })
})
