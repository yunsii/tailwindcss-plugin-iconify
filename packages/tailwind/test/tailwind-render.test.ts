import { readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'

import { resolve } from 'pathe'
import tailwindcss from 'tailwindcss'
import plugin from 'tailwindcss/plugin'
import { describe, expect, it } from 'vitest'

import type { IconcatCatalog } from '@iconcat/core'
import type { Config } from 'tailwindcss'

import { createIconcatCSSArtifact, generateIconcatCSS } from '../src/catalog-css'
import { fromTailwindConfigSync } from '../src/config'
import { icons } from '../src/plugin'

import type { IconcatCSSArtifactOptions } from '../src/catalog-css'

// Same postcss instance Tailwind uses; it is not a direct dependency.
const tailwindRequire = createRequire(createRequire(import.meta.url).resolve('tailwindcss/package.json'))
const postcss = tailwindRequire('postcss') as typeof import('postcss').default

interface TestManifestFile {
  file: string
}

interface TestManifest {
  allowlist?: { files: Record<string, TestManifestFile[]> }
  files?: Record<string, TestManifestFile>
  global?: TestManifestFile[]
  pages?: Record<string, TestManifestFile[]>
}

const hocus = plugin(({ addVariant }) => {
  addVariant('hocus', ['&:hover', '&:focus'])
})

function createTailwindConfig(overrides: Partial<Config> = {}): Config {
  return {
    content: [],
    plugins: [
      icons({
        prefix: 'i',
        static: {
          'mdi-light': '*',
        },
      }),
      hocus,
    ],
    ...overrides,
  }
}

function getTailwindOptions(config: Config): IconcatCSSArtifactOptions {
  const result = fromTailwindConfigSync(config as never, { cwd: process.cwd() })
  return {
    ...result.icons!.css,
  }
}

async function writeArtifact(
  name: string,
  options: IconcatCSSArtifactOptions,
  catalog: IconcatCatalog,
) {
  const cwd = resolve(tmpdir(), `iconcat-tailwind-render-${name}-${process.pid}`)
  await rm(cwd, { recursive: true, force: true })
  await createIconcatCSSArtifact({
    output: '.iconcat/iconcat.[hash].css',
    manifest: '.iconcat/manifest.json',
    ...options,
  }).write({ cwd, catalog })

  const manifest = JSON.parse(
    await readFile(resolve(cwd, '.iconcat/manifest.json'), 'utf8'),
  ) as TestManifest
  const read = (file: TestManifestFile | undefined) =>
    file ? readFile(resolve(cwd, '.iconcat', file.file), 'utf8') : Promise.resolve('')

  return { cwd, manifest, read }
}

async function compileMainCSS(config: Config, classNames: string[]) {
  const result = await postcss([
    tailwindcss({
      ...config,
      content: [{ raw: classNames.join(' '), extension: 'html' }],
    }) as never,
  ]).process('@tailwind base;@tailwind components;@tailwind utilities;', { from: undefined })

  return result.root
}

function getSelectors(css: string) {
  const selectors: string[] = []
  postcss.parse(css).walkRules((rule) => {
    selectors.push(rule.selector)
  })
  return selectors
}

const variantClassNames = [
  'i-mdi-light--home',
  'i-[mdi-light--account]',
  'before:i-mdi-light--home',
  'hover:i-[mdi-light--cog]',
  'rtl:i-[mdi-light--account]',
  'hocus:i-mdi-light--cog',
  '!i-mdi-light--magnify',
  'sm:i-mdi-light--home',
]

const variantCatalog: IconcatCatalog = {
  version: 1,
  icons: {
    'mdi-light': ['account', 'cog', 'home', 'magnify'],
  },
  entries: {
    'src/app/page.tsx': {
      icons: {
        'mdi-light': ['account', 'cog', 'home', 'magnify'],
      },
      classNames: {
        'mdi-light:account': ['i-[mdi-light--account]', 'rtl:i-[mdi-light--account]'],
        'mdi-light:cog': ['hocus:i-mdi-light--cog', 'hover:i-[mdi-light--cog]'],
        'mdi-light:home': ['before:i-mdi-light--home', 'i-mdi-light--home', 'sm:i-mdi-light--home'],
        'mdi-light:magnify': ['!i-mdi-light--magnify'],
      },
    },
  },
}

describe('tailwind-rendered catalog CSS', () => {
  it('attaches the Tailwind v3 config as the CSS render target', () => {
    const config = createTailwindConfig()
    const result = fromTailwindConfigSync(config as never, { cwd: '/project' })

    expect(result.icons?.css.tailwind).toEqual({
      config,
      cwd: '/project',
    })
  })

  it('renders recorded static, arbitrary, variant and important class names', async () => {
    const { manifest, read } = await writeArtifact(
      'variants',
      { ...getTailwindOptions(createTailwindConfig()), artifactMode: 'global' },
      variantCatalog,
    )
    const css = await read(manifest.files?.normal)

    expect(css).toContain('.i-mdi-light--home {')
    expect(css).toContain('.i-\\[mdi-light--account\\] {')
    expect(css).toContain('.before\\:i-mdi-light--home::before {')
    expect(css).toContain('.hover\\:i-\\[mdi-light--cog\\]:hover {')
    expect(css).toContain('.rtl\\:i-\\[mdi-light--account\\]:where([dir="rtl"], [dir="rtl"] *) {')
    expect(css).toContain('.hocus\\:i-mdi-light--cog:hover {')
    expect(css).toContain('.hocus\\:i-mdi-light--cog:focus {')
    expect(css).toContain('@media (min-width: 640px)')
    expect(css).toMatch(/\.\\!i-mdi-light--magnify \{[^}]*!important/)
    // Only recorded class names are rendered.
    expect(css).not.toContain('.i-\\[mdi-light--home\\]')
    expect(css).not.toContain('.i-mdi-light--cog {')

    // Parsing the artifact yields `--svg` values without trailing whitespace.
    const svgValues: string[] = []
    postcss.parse(css).walkDecls('--svg', (decl) => {
      svgValues.push(decl.value)
    })
    expect(svgValues.length).toBeGreaterThan(0)
    expect(svgValues.filter((value) => value !== value.trim())).toEqual([])
  })

  it('matches the icon selectors of the project main CSS', async () => {
    const config = createTailwindConfig({ important: '#app' })
    const { manifest, read } = await writeArtifact(
      'parity',
      { ...getTailwindOptions(config), artifactMode: 'global' },
      variantCatalog,
    )
    const css = await read(manifest.files?.normal)
    const mainSelectors = new Set<string>()
    ;(await compileMainCSS(config, variantClassNames)).walkRules((rule) => {
      if (/\.(?:[\w\\:[\]!-]+\\:)?\\?!?i-/.test(rule.selector)) {
        mainSelectors.add(rule.selector)
      }
    })
    const selectors = getSelectors(css)

    expect(selectors.length).toBeGreaterThan(variantClassNames.length)
    expect(new Set(selectors)).toEqual(mainSelectors)
  })

  it('splits Tailwind-rendered rules across page layers', async () => {
    const { manifest, read } = await writeArtifact(
      'pages',
      { ...getTailwindOptions(createTailwindConfig()), artifactMode: 'page' },
      {
        version: 1,
        icons: {
          'mdi-light': ['account', 'cog', 'home'],
        },
        entries: {
          'src/app/layout.tsx': {
            scope: 'global',
            icons: { 'mdi-light': ['home'] },
            classNames: { 'mdi-light:home': ['i-mdi-light--home'] },
          },
          'src/app/a/page.tsx': {
            icons: { 'mdi-light': ['account'] },
            classNames: { 'mdi-light:account': ['before:i-mdi-light--account'] },
          },
          'src/app/b/page.tsx': {
            icons: { 'mdi-light': ['cog'] },
            classNames: { 'mdi-light:cog': ['sm:i-[mdi-light--cog]'] },
          },
        },
      },
    )
    const globalCSS = await read(manifest.global?.[0])
    const pageA = await read(manifest.pages?.['src/app/a/page.tsx']?.[0])
    const pageB = await read(manifest.pages?.['src/app/b/page.tsx']?.[0])

    expect(getSelectors(globalCSS)).toEqual(['.i-mdi-light--home'])
    expect(getSelectors(pageA)).toEqual(['.before\\:i-mdi-light--account::before'])
    expect(getSelectors(pageB)).toEqual(['.sm\\:i-\\[mdi-light--cog\\]'])
    expect(pageB).toContain('@media (min-width: 640px)')
  })

  it('renders static and arbitrary forms for allowlist icons without recorded class names', async () => {
    const { manifest, read } = await writeArtifact(
      'allowlist',
      { ...getTailwindOptions(createTailwindConfig()), artifactMode: 'page' },
      {
        version: 1,
        icons: {
          'mdi-light': ['bell', 'home'],
        },
        entries: {
          'src/app/page.tsx': {
            allowlistIcons: { 'mdi-light': ['bell'] },
            icons: { 'mdi-light': ['bell', 'home'] },
            classNames: { 'mdi-light:home': ['i-mdi-light--home'] },
          },
        },
      },
    )
    const allowlistCSS = await read(manifest.allowlist?.files['src/app/page.tsx']?.[0])
    const pageCSS = await read(manifest.pages?.['src/app/page.tsx']?.[0])

    expect(getSelectors(allowlistCSS).sort()).toEqual([
      '.i-\\[mdi-light--bell\\]',
      '.i-mdi-light--bell',
    ])
    expect(getSelectors(pageCSS)).toEqual(['.i-mdi-light--home'])
  })

  it('falls back to base class names when recorded class names render nothing', async () => {
    const { manifest, read } = await writeArtifact(
      'unparsed',
      { ...getTailwindOptions(createTailwindConfig()), artifactMode: 'global' },
      {
        version: 1,
        icons: { 'mdi-light': ['home'] },
        entries: {
          'src/app/page.tsx': {
            icons: { 'mdi-light': ['home'] },
            classNames: { 'mdi-light:home': ['unknown-variant:i-mdi-light--home'] },
          },
        },
      },
    )

    expect(getSelectors(await read(manifest.files?.normal)).sort()).toEqual([
      '.i-\\[mdi-light--home\\]',
      '.i-mdi-light--home',
    ])
  })

  it('writes static and arbitrary selectors without a Tailwind config', () => {
    const css = generateIconcatCSS({ 'mdi-light': ['home'] }, { prefix: 'i' })

    expect(css).toContain('.i-mdi-light--home, .i-\\[mdi-light--home\\]')
    expect(getSelectors(css)).toContain('.i-mdi-light--home, .i-\\[mdi-light--home\\]')
  })
})
