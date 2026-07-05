import { readFileSync } from 'fs-extra'
import { resolve } from 'pathe'
import { describe, expect, it } from 'vitest'

import {
  generateFigmaIconPreviewDemo,
  outputDir,
} from '../../../fixtures/icon-preview-demo/figma/generate'

describe('figma icon preview demo fixture', () => {
  it('generates the checked-in JSON fixture', () => {
    const jsonPath = generateFigmaIconPreviewDemo()

    expect(jsonPath).toBe(resolve(outputDir, 'figma-demo/icons.json'))
    const iconsJson = readFileSync(resolve(outputDir, 'figma-demo/icons.json'), 'utf8')

    expect(iconsJson).toContain('"prefix": "figma-demo"')
    expect(iconsJson).not.toContain('lastModified')
    expect(iconsJson).toContain('"alert-triangle"')
    expect(iconsJson).toContain('"copy-document"')
    expect(iconsJson).toContain('"logos-angular"')
    expect(iconsJson).toContain('"logos-nodejs"')
    expect(iconsJson).toContain('"logos-pnpm"')
    expect(iconsJson).toContain('"logos-svelte"')
    expect(iconsJson).toContain('"figma-node-selected-state-extra-long-name"')
    expect(iconsJson).not.toContain('"figma-brand-hardcoded-fill"')
    expect(iconsJson).not.toContain('"figma-gradient-hardcoded"')
  })
})
