import { mkdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'

import { IconSet } from '@iconify/tools'
import { readFileSync } from 'fs-extra'
import { resolve } from 'pathe'
import { describe, expect, it } from 'vitest'

import { writeIconifyJSONs } from '../src/extensions/figma-icon-sets/node'

describe('figma icon set writer', () => {
  it('writes stable JSON without timestamp-only changes and renders searchable preview', async () => {
    const cwd = resolve(tmpdir(), `iconcat-figma-write-${process.pid}`)
    const outputDir = resolve(cwd, 'figma')

    await rm(cwd, { recursive: true, force: true })
    await mkdir(cwd, { recursive: true })

    const iconSet = createIconSet(111)

    writeIconifyJSONs([iconSet], {
      mode: 'full-update',
      outputDir,
    })

    const iconsJsonPath = resolve(outputDir, 'demo/icons.json')
    const iconsHtmlPath = resolve(outputDir, 'icons.html')
    const firstJson = readFileSync(iconsJsonPath, 'utf8')
    const firstHtml = readFileSync(iconsHtmlPath, 'utf8')
    const firstJsonStat = await stat(iconsJsonPath)
    const firstHtmlStat = await stat(iconsHtmlPath)

    expect(firstJson).not.toContain('lastModified')
    expect(firstJson.indexOf('"alpha"')).toBeLessThan(firstJson.indexOf('"zeta"'))
    expect(firstHtml).toContain('id="search"')
    expect(firstHtml).toContain('id="custom-color"')
    expect(firstHtml).toContain('data-copy="icon-[demo--alpha]"')
    expect(firstHtml).toContain('data-copy="icon-demo--alpha"')
    expect(firstHtml).toContain('data-search="alpha demo:alpha icon-[demo--alpha] icon-demo--alpha"')

    writeIconifyJSONs([createIconSet(222)], {
      mode: 'full-update',
      outputDir,
    })

    expect(readFileSync(iconsJsonPath, 'utf8')).toBe(firstJson)
    expect(readFileSync(iconsHtmlPath, 'utf8')).toBe(firstHtml)
    expect((await stat(iconsJsonPath)).mtimeMs).toBe(firstJsonStat.mtimeMs)
    expect((await stat(iconsHtmlPath)).mtimeMs).toBe(firstHtmlStat.mtimeMs)
  })

  it('groups recolorable and fixed-color icons in the preview without splitting JSON', async () => {
    const cwd = resolve(tmpdir(), `iconcat-figma-write-color-preview-${process.pid}`)
    const outputDir = resolve(cwd, 'figma')

    await rm(cwd, { recursive: true, force: true })
    await mkdir(cwd, { recursive: true })

    writeIconifyJSONs([createMixedColorIconSet()], {
      mode: 'full-update',
      outputDir,
    })

    const iconsJson = readFileSync(resolve(outputDir, 'demo/icons.json'), 'utf8')
    const previewHtml = readFileSync(resolve(outputDir, 'icons.html'), 'utf8')

    expect(iconsJson).toContain('"prefix": "demo"')
    expect(iconsJson).toContain('"animated"')
    expect(iconsJson).toContain('"masked"')
    expect(iconsJson).toContain('"outline"')
    expect(iconsJson).toContain('"brand"')
    expect(previewHtml).toContain('<h2>demo</h2>')
    expect(previewHtml).toContain('Supports color (3)')
    expect(previewHtml).toContain('Fixed Figma colors (1)')
    expect(previewHtml).toContain('data-copy="icon-[demo--brand]"')
    expect(previewHtml).toContain('data-copy="icon-demo--brand"')
  })
})

function createIconSet(lastModified: number) {
  return new IconSet({
    prefix: 'demo',
    lastModified,
    icons: {
      zeta: {
        body: '<path d="M0 0h16v16H0z"/>',
        width: 16,
        height: 16,
      },
      alpha: {
        body: '<path d="M2 2h12v12H2z"/>',
        width: 16,
        height: 16,
      },
    },
  })
}

function createMixedColorIconSet() {
  return new IconSet({
    prefix: 'demo',
    icons: {
      outline: {
        body: '<path fill="none" stroke="currentColor" d="M2 2h12v12H2z"/>',
        width: 16,
        height: 16,
      },
      animated: {
        body: '<path fill="currentColor" d="M0 0h16v16H0z" opacity="0"><animate fill="freeze" attributeName="opacity" dur="0.2s" values="0;1"/></path>',
        width: 16,
        height: 16,
      },
      masked: {
        body: '<mask id="demo"><path stroke="#fff" d="M2 2h12v12H2z"/></mask><rect width="16" height="16" fill="currentColor" mask="url(#demo)"/>',
        width: 16,
        height: 16,
      },
      brand: {
        body: '<path fill="#0ea5e9" d="M0 0h16v16H0z"/>',
        width: 16,
        height: 16,
      },
    },
  })
}
