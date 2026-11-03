import { readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'

import {
  getIconcatCSSLinksFromManifest,
  getIconcatManifestFiles,
  getIconcatPageCSSFilesFromManifest,
  toIconcatCSSLinks,
} from '@iconcat/adapter-utils'
import { resolve } from 'pathe'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'

import type { IconcatCSSManifest } from '@iconcat/adapter-utils'
import type { IconcatCatalog } from '@iconcat/core'
import type { Config } from 'tailwindcss'

import { createIconcatCSSArtifact, generateIconcatCSS } from '../src/catalog-css'
import { fromTailwindConfigSync } from '../src/config'
import { icons } from '../src/plugin'
import { splitIconCSS } from '../src/split-css'

import type { IconcatCSSArtifactOptions } from '../src/catalog-css'

const fixtureNormalCSS = resolve(__dirname, '../../../fixtures/icon-preview-demo/global/iconcat.ab74fcb898.css')

interface FlatDecl {
  important: boolean
  path: string
  prop: string
  value: string
}

/** Declarations with the selector and at-rule chain that owns them, in order. */
function flattenDecls(css: string): FlatDecl[] {
  const decls: FlatDecl[] = []
  postcss.parse(css).walkDecls((decl) => {
    const path: string[] = []
    for (let parent = decl.parent; parent && parent.type !== 'root'; parent = parent.parent as typeof parent) {
      path.unshift(parent.type === 'rule'
        ? (parent as postcss.Rule).selector
        : `@${(parent as postcss.AtRule).name} ${(parent as postcss.AtRule).params}`)
    }
    decls.push({ important: !!decl.important, path: path.join(' > '), prop: decl.prop, value: decl.value.trim() })
  })
  return decls
}

const key = (decl: FlatDecl) => JSON.stringify([decl.path, decl.prop, decl.value, decl.important])

/**
 * Layout + paint is equivalent to the unsplit CSS: same declarations under the
 * same selector/at-rule paths, and each property keeps its relative order, so
 * loading paint right after layout keeps the cascade of every property.
 */
function expectEquivalentSplit(css: string, layout: string, paint: string) {
  const original = flattenDecls(css)
  const layoutDecls = flattenDecls(layout)
  const paintDecls = flattenDecls(paint)

  expect([...layoutDecls, ...paintDecls].map(key).sort()).toEqual(original.map(key).sort())

  const layoutProps = new Set(layoutDecls.map((decl) => decl.prop))
  const paintProps = new Set(paintDecls.map((decl) => decl.prop))
  expect([...layoutProps].filter((prop) => paintProps.has(prop))).toEqual([])

  const byProp = (decls: FlatDecl[], prop: string) => decls.filter((decl) => decl.prop === prop).map(key)
  for (const prop of new Set(original.map((decl) => decl.prop))) {
    const side = layoutProps.has(prop) ? layoutDecls : paintDecls
    expect(byProp(side, prop)).toEqual(byProp(original, prop))
  }

  return { layoutDecls, original, paintDecls }
}

function expectNoPaintInLayout(layoutDecls: FlatDecl[], svgVariable = '--svg') {
  expect(layoutDecls.filter((decl) =>
    /^(?:-webkit-)?(?:background|mask)/.test(decl.prop)
    || decl.prop === 'color'
    || decl.prop === svgVariable)).toEqual([])
}

function createTailwindConfig(): Config {
  return {
    content: [],
    plugins: [
      icons({
        prefix: 'i',
        static: {
          'mdi-light': '*',
          'logos': ['react'],
        },
      }),
    ],
  }
}

function getTailwindOptions(config: Config): IconcatCSSArtifactOptions {
  return {
    ...fromTailwindConfigSync(config as never, { cwd: process.cwd() }).icons!.css,
  }
}

async function writeArtifact(
  name: string,
  options: IconcatCSSArtifactOptions,
  catalog: IconcatCatalog,
) {
  const cwd = resolve(tmpdir(), `iconcat-split-${name}-${process.pid}`)
  await rm(cwd, { recursive: true, force: true })
  await createIconcatCSSArtifact({
    output: '.iconcat/iconcat.[hash].css',
    manifest: '.iconcat/manifest.json',
    publicPath: '/iconcat',
    ...options,
  }).write({ cwd, catalog })

  const manifest = JSON.parse(
    await readFile(resolve(cwd, '.iconcat/manifest.json'), 'utf8'),
  ) as IconcatCSSManifest
  const read = (file: { file: string } | undefined) =>
    file ? readFile(resolve(cwd, '.iconcat', file.file), 'utf8') : Promise.resolve('')

  return { cwd, manifest, read }
}

const variantCatalog: IconcatCatalog = {
  version: 1,
  icons: {
    'logos': ['react'],
    'mdi-light': ['account', 'cog', 'home', 'magnify'],
  },
  entries: {
    'src/app/layout.tsx': {
      priority: true,
      icons: { 'mdi-light': ['magnify'] },
      classNames: { 'mdi-light:magnify': ['i-mdi-light--magnify'] },
    },
    'src/app/page.tsx': {
      icons: {
        'logos': ['react'],
        'mdi-light': ['account', 'cog', 'home'],
      },
      classNames: {
        'logos:react': ['after:i-logos--react'],
        'mdi-light:account': ['i-[mdi-light--account]', 'rtl:i-[mdi-light--account]'],
        'mdi-light:cog': ['hover:i-[mdi-light--cog]', '!i-mdi-light--cog'],
        'mdi-light:home': ['before:i-mdi-light--home', 'i-mdi-light--home', 'sm:i-mdi-light--home'],
      },
    },
  },
}

describe('splitIconCSS', () => {
  it('splits the icon preview fixture into equivalent layout and paint CSS', async () => {
    const css = await readFile(fixtureNormalCSS, 'utf8')
    const { layout, paint, unknownCustomProperties } = splitIconCSS(css)
    const { layoutDecls, paintDecls } = expectEquivalentSplit(css, layout, paint)

    expectNoPaintInLayout(layoutDecls)
    expect(new Set(layoutDecls.map((decl) => decl.prop))).toEqual(new Set(['display', 'width', 'height']))
    expect(paintDecls.some((decl) => decl.prop === '--svg')).toBe(true)
    expect(unknownCustomProperties).toEqual([])
    // Selectors dominate the layout CSS; the SVG data URIs all move to paint.
    expect(layout.length).toBeLessThan(css.length / 5)
  })

  it('moves a custom varName to the paint CSS', () => {
    const css = generateIconcatCSS({ 'mdi-light': ['home'], 'logos': ['react'] }, { varName: 'icon' })
    expect(css).toContain('--icon:')

    const { layout, paint, unknownCustomProperties } = splitIconCSS(css, { varName: 'icon' })
    const { layoutDecls } = expectEquivalentSplit(css, layout, paint)

    expectNoPaintInLayout(layoutDecls, '--icon')
    expect(paint).toContain('--icon:')
    expect(unknownCustomProperties).toEqual([])
  })

  it('reports unknown custom properties and keeps them in the layout CSS', () => {
    const css = '.a { width: 1em; --custom-size: 2px; --tw-content: ""; --svg: url(x); mask-image: var(--svg) }'
    const result = splitIconCSS(css)

    expect(result.unknownCustomProperties).toEqual(['--custom-size'])
    expect(result.layout).toContain('--custom-size')
    expect(result.layout).toContain('--tw-content')
    expect(result.paint).not.toContain('--custom-size')
  })

  it('keeps at-rule structure and drops empty rules', () => {
    const css = [
      '@media (min-width: 640px) { .a { width: 1em; background: red } .b { color: blue } }',
      '@keyframes spin { to { transform: rotate(1turn) } }',
      '.c { display: none }',
    ].join('\n')
    const { layout, paint } = splitIconCSS(css)

    expectEquivalentSplit(css, layout, paint)
    expect(flattenDecls(paint).map((decl) => decl.path)).toEqual([
      '@media (min-width: 640px) > .a',
      '@media (min-width: 640px) > .b',
    ])
    expect(layout).not.toContain('.b')
    expect(paint).not.toContain('.c')
    expect(paint).not.toContain('@keyframes')
    expect(layout).toContain('@keyframes spin')
  })
})

describe('splitPaint artifacts', () => {
  it('does not add split files by default', async () => {
    const { manifest } = await writeArtifact('default', { artifactMode: 'global' }, variantCatalog)

    expect(manifest.files?.normal?.split).toBeUndefined()
    expect(getIconcatManifestFiles(manifest)).toHaveLength(2)
  })

  it('splits the Tailwind-rendered global normal layer and keeps the unsplit file', async () => {
    const { cwd, manifest, read } = await writeArtifact('global', {
      ...getTailwindOptions(createTailwindConfig()),
      artifactMode: 'global',
      clean: true,
      splitPaint: true,
    }, variantCatalog)
    const normal = manifest.files!.normal!
    const priority = manifest.files!.priority!

    expect(priority.split).toBeUndefined()
    expect(normal.split?.layout.href).toBe(`/iconcat/${normal.split?.layout.file}`)
    expect(normal.split?.paint.href).toBe(`/iconcat/${normal.split?.paint.file}`)

    const css = await read(normal)
    const layout = await read(normal.split?.layout)
    const paint = await read(normal.split?.paint)
    const { layoutDecls } = expectEquivalentSplit(css, layout, paint)

    expectNoPaintInLayout(layoutDecls)
    // Pseudo-element boxes from `before:`/`after:` keep their content in the layout.
    expect(layoutDecls.some((decl) => decl.path.includes('::before') && decl.prop === 'content')).toBe(true)
    expect(layout).toContain('@media (min-width: 640px)')
    expect(paint).toContain('@media (min-width: 640px)')
    expect(paint).toMatch(/!important/)

    // Unsplit, layout and paint files are all installed; `clean` keeps them.
    const files = getIconcatManifestFiles(manifest)
    expect(files).toEqual([
      priority.file,
      normal.file,
      normal.split!.layout.file,
      normal.split!.paint.file,
    ])
    expect((await readdir(resolve(cwd, '.iconcat'))).filter((file) => file.endsWith('.css')).sort())
      .toEqual([...files].sort())

    // Adapters that do not opt in keep loading the unsplit files.
    expect(getIconcatCSSLinksFromManifest(manifest)).toEqual([
      { href: priority.href },
      { href: normal.href },
    ])
    expect(getIconcatCSSLinksFromManifest(manifest, { deferPaint: true })).toEqual([
      { href: priority.href },
      { href: normal.split!.layout.href },
      { deferred: true, href: normal.split!.paint.href },
    ])
  })

  it('splits non-priority page layers only', async () => {
    const { manifest, read } = await writeArtifact('page', {
      artifactMode: 'page',
      splitPaint: true,
    }, {
      version: 1,
      icons: { 'mdi-light': ['account', 'cog', 'home'] },
      entries: {
        'src/pages/_app.tsx': { icons: { 'mdi-light': ['home'] } },
        'src/pages/a/index.tsx': { icons: { 'mdi-light': ['account'] } },
        'src/pages/b/index.tsx': { icons: { 'mdi-light': ['cog'] }, priority: true },
      },
    })

    expect(manifest.global?.[0]?.priority).toBe(true)
    expect(manifest.global?.[0]?.split).toBeUndefined()

    const [pageA] = getIconcatPageCSSFilesFromManifest(manifest, '/a')
    const [pageB] = getIconcatPageCSSFilesFromManifest(manifest, '/b')

    expect(pageB?.priority).toBe(true)
    expect(pageB?.split).toBeUndefined()
    expect(pageA?.split).toBeDefined()
    expectEquivalentSplit(await read(pageA), await read(pageA?.split?.layout), await read(pageA?.split?.paint))

    expect(toIconcatCSSLinks([pageA!, pageB!], { deferPaint: true })).toEqual([
      { href: pageA!.split!.layout.href },
      { deferred: true, href: pageA!.split!.paint.href },
      { href: pageB!.href, priority: true },
    ])
    expect(getIconcatManifestFiles(manifest)).toEqual(expect.arrayContaining([
      pageA!.split!.layout.file,
      pageA!.split!.paint.file,
    ]))
  })
})
