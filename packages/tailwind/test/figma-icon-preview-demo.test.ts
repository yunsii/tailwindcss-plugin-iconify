import { readFileSync } from 'fs-extra'
import { resolve } from 'pathe'
import { describe, expect, it } from 'vitest'

import {
  generateFigmaIconPreviewDemo,
  outputDir,
} from '../../../fixtures/icon-preview-demo/figma/generate'

describe('figma icon preview demo fixture', () => {
  it('generates the checked-in preview fixture', () => {
    const previewPath = generateFigmaIconPreviewDemo()

    const html = readFileSync(previewPath, 'utf8')
    const iconsJson = readFileSync(resolve(outputDir, 'figma-demo/icons.json'), 'utf8')

    expect(html).toContain('figma-demo icon preview')
    expect(html).toContain('<h2>figma-demo</h2>')
    expect(html).toContain('Supports color (12)')
    expect(html).toContain('Fixed Figma colors (4)')
    expect(html).toContain('id="search"')
    expect(html).toContain('id="custom-color"')
    expect(html).toContain('data-color="#2563eb"')
    expect(html).toContain('data-copy="icon-[figma-demo--alert-triangle]"')
    expect(html).toContain('data-copy="icon-figma-demo--alert-triangle"')
    expect(html).toContain('data-search="copy-document figma-demo:copy-document icon-[figma-demo--copy-document] icon-figma-demo--copy-document"')
    expect(html).toContain('data-copy="icon-[figma-demo--logos-angular]"')
    expect(html).toContain('data-copy="icon-[figma-demo--logos-nodejs]"')
    expect(html).toContain('data-copy="icon-[figma-demo--logos-pnpm]"')
    expect(html).toContain('data-copy="icon-[figma-demo--logos-svelte]"')
    expect(html).toContain('figma-node-selected-state-extra-long-name')
    expect(html).not.toContain('figma-brand-hardcoded-fill')
    expect(html).not.toContain('figma-gradient-hardcoded')
    expect(iconsJson).toContain('"prefix": "figma-demo"')
    expect(iconsJson).not.toContain('lastModified')
    expect(iconsJson).toContain('"logos-angular"')
    expect(iconsJson).toContain('"logos-nodejs"')
    expect(iconsJson).not.toContain('"figma-gradient-hardcoded"')
  })
})
