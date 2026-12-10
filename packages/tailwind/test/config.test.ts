import { mkdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'

import { resolve } from 'pathe'
import { describe, expect, it } from 'vitest'

import { defineIconcatTailwindIcons, fromTailwindConfig, fromTailwindConfigSync } from '../src/config'
import { icons } from '../src/plugin'

const require = createRequire(import.meta.url)

describe('iconcat Tailwind shared icon config', () => {
  it('derives Tailwind, extractor, and CSS options from one icon config', () => {
    const cus = {
      prefix: 'cus',
      icons: {
        play: {
          body: '<path />',
        },
      },
      aliases: {
        run: {
          parent: 'play',
        },
      },
    }
    const config = defineIconcatTailwindIcons({
      prefix: 'i',
      iconSets: {
        cus,
      },
      static: {
        'bx': '*',
        'svg-spinners': ['180-ring-with-bg'],
      },
      stringLiterals: false,
    })

    expect(config.tailwind).toEqual({
      prefix: 'i',
      iconSets: {
        cus,
      },
      static: {
        'bx': '*',
        'svg-spinners': ['180-ring-with-bg'],
      },
    })
    expect(config.extractor).toEqual({
      classPrefixes: ['i'],
      iconSets: {
        'cus': {
          aliases: {
            run: {
              parent: 'play',
            },
          },
          icons: {
            play: {
              body: '<path />',
            },
          },
        },
        'bx': true,
        'svg-spinners': ['180-ring-with-bg'],
      },
      stringLiterals: false,
    })
    expect(config.css).toEqual({
      prefix: 'i',
      iconSets: {
        cus,
      },
    })
  })

  it('uses the default icon class prefix and supports static icon-set arrays', () => {
    const config = defineIconcatTailwindIcons({
      static: ['mdi-light'],
    })

    expect(config.tailwind.prefix).toBeUndefined()
    expect(config.extractor).toEqual({
      classPrefixes: ['icon'],
      iconSets: {
        'mdi-light': true,
      },
    })
    expect(config.css.prefix).toBeUndefined()
  })

  it('derives content and icon options from an Iconcat Tailwind plugin instance', () => {
    const result = fromTailwindConfigSync({
      content: {
        files: [
          'src/**/*.{ts,tsx}',
          '!src/**/*.stories.{ts,tsx}',
        ],
      },
      plugins: [
        icons({
          prefix: 'i',
          static: {
            'mdi-light': ['home'],
          },
        }),
      ],
    })

    expect(result.content).toEqual([
      'src/**/*.ts',
      'src/**/*.tsx',
      '!src/**/*.stories.ts',
      '!src/**/*.stories.tsx',
    ])
    expect(result.icons?.extractor).toEqual({
      classPrefixes: ['i'],
      iconSets: {
        'mdi-light': ['home'],
      },
    })
    expect(result.icons?.css.prefix).toBe('i')
  })

  it('loads Tailwind v3 config files through Tailwind loadConfig', async () => {
    const cwd = resolve(tmpdir(), `iconcat-tailwind-config-${process.pid}`)
    const pluginPath = resolve(__dirname, '../src/plugin.ts')

    await rm(cwd, { recursive: true, force: true })
    await mkdir(cwd, { recursive: true })
    await writeFile(
      resolve(cwd, 'tailwind.config.cjs'),
      [
        `const { icons } = require(${JSON.stringify(pluginPath)})`,
        'module.exports = {',
        '  content: ["src/**/*.tsx"],',
        '  plugins: [icons({ prefix: "i", static: { "mdi-light": ["home"] } })],',
        '}',
      ].join('\n'),
    )

    const result = fromTailwindConfigSync('tailwind.config.cjs', { cwd })

    expect(result.content).toEqual(['src/**/*.tsx'])
    expect(result.icons?.extractor).toEqual({
      classPrefixes: ['i'],
      iconSets: {
        'mdi-light': ['home'],
      },
    })
  })

  it('loads the default Tailwind config file from cwd', async () => {
    const cwd = resolve(tmpdir(), `iconcat-tailwind-default-config-${process.pid}`)
    const pluginPath = resolve(__dirname, '../src/plugin.ts')

    await rm(cwd, { recursive: true, force: true })
    await mkdir(cwd, { recursive: true })
    await writeFile(
      resolve(cwd, 'tailwind.config.cjs'),
      [
        `const { icons } = require(${JSON.stringify(pluginPath)})`,
        'module.exports = {',
        '  content: ["app/**/*.tsx"],',
        '  plugins: [icons({ prefix: "i", static: { "mdi-light": ["cog"] } })],',
        '}',
      ].join('\n'),
    )

    const result = fromTailwindConfigSync({ cwd })

    expect(result.content).toEqual(['app/**/*.tsx'])
    expect(result.icons?.extractor).toEqual({
      classPrefixes: ['i'],
      iconSets: {
        'mdi-light': ['cog'],
      },
    })
  })

  it('applies and restores env overrides while loading Tailwind config files', async () => {
    const cwd = resolve(tmpdir(), `iconcat-tailwind-env-config-${process.pid}`)
    const pluginPath = resolve(__dirname, '../src/plugin.ts')
    const previous = process.env.ICONCAT_TAILWIND_CONFIG

    await rm(cwd, { recursive: true, force: true })
    await mkdir(cwd, { recursive: true })
    await writeFile(
      resolve(cwd, 'tailwind.config.cjs'),
      [
        `const { icons } = require(${JSON.stringify(pluginPath)})`,
        'module.exports = {',
        '  content: ["app/**/*.tsx"],',
        '  plugins: process.env.ICONCAT_TAILWIND_CONFIG === "1"',
        '    ? [icons({ prefix: "i", static: { "mdi-light": ["home"] } })]',
        '    : [],',
        '}',
      ].join('\n'),
    )

    try {
      const result = fromTailwindConfigSync({
        cwd,
        env: {
          ICONCAT_TAILWIND_CONFIG: '1',
        },
      })

      expect(result.icons?.extractor).toEqual({
        classPrefixes: ['i'],
        iconSets: {
          'mdi-light': ['home'],
        },
      })
      expect(process.env.ICONCAT_TAILWIND_CONFIG).toBe(previous)
    } finally {
      if (previous === undefined) {
        delete process.env.ICONCAT_TAILWIND_CONFIG
      } else {
        process.env.ICONCAT_TAILWIND_CONFIG = previous
      }
    }
  })

  it('merges explicit options when the first argument is also an options object', async () => {
    const cwd = resolve(tmpdir(), `iconcat-tailwind-merged-options-${process.pid}`)
    const pluginPath = resolve(__dirname, '../src/plugin.ts')
    const previous = process.env.ICONCAT_TAILWIND_CONFIG

    await rm(cwd, { recursive: true, force: true })
    await mkdir(cwd, { recursive: true })
    await writeFile(
      resolve(cwd, 'tailwind.config.cjs'),
      [
        `const { icons } = require(${JSON.stringify(pluginPath)})`,
        'module.exports = {',
        '  content: ["app/**/*.tsx"],',
        '  plugins: process.env.ICONCAT_TAILWIND_CONFIG === "1"',
        '    ? [icons({ prefix: "i", static: { "mdi-light": ["cog"] } })]',
        '    : [],',
        '}',
      ].join('\n'),
    )

    try {
      const result = fromTailwindConfigSync({
        env: {
          ICONCAT_TAILWIND_CONFIG: '0',
        },
      }, {
        cwd,
        env: {
          ICONCAT_TAILWIND_CONFIG: '1',
        },
      })

      expect(result.content).toEqual(['app/**/*.tsx'])
      expect(result.icons?.extractor).toEqual({
        classPrefixes: ['i'],
        iconSets: {
          'mdi-light': ['cog'],
        },
      })
      expect(process.env.ICONCAT_TAILWIND_CONFIG).toBe(previous)
    } finally {
      if (previous === undefined) {
        delete process.env.ICONCAT_TAILWIND_CONFIG
      } else {
        process.env.ICONCAT_TAILWIND_CONFIG = previous
      }
    }
  })

  it('uses Tailwind content parsing for relative config files', async () => {
    const cwd = resolve(tmpdir(), `iconcat-tailwind-relative-config-${process.pid}`)
    const pluginPath = resolve(__dirname, '../src/plugin.ts')

    await rm(cwd, { recursive: true, force: true })
    await mkdir(resolve(cwd, 'config'), { recursive: true })
    await writeFile(
      resolve(cwd, 'config/tailwind.config.cjs'),
      [
        `const { icons } = require(${JSON.stringify(pluginPath)})`,
        'module.exports = {',
        '  content: {',
        '    relative: true,',
        '    files: ["../app/**/*.tsx", "!../app/**/*.stories.tsx"],',
        '  },',
        '  plugins: [icons({ prefix: "i", static: { "mdi-light": ["home"] } })],',
        '}',
      ].join('\n'),
    )

    const result = fromTailwindConfigSync('config/tailwind.config.cjs', { cwd })

    expect(result.content).toEqual([
      'app/**/*.tsx',
      '!app/**/*.stories.tsx',
    ])
  })

  it('reports actionable Tailwind v4 CSS entry failures', async () => {
    const expectedError = canResolveTailwindNode()
      ? 'missing-tailwind-v4.css'
      : '@tailwindcss/node'

    await expect(fromTailwindConfig(
      { css: 'missing-tailwind-v4.css' },
    )).rejects.toThrow(expectedError)
  })
})

function canResolveTailwindNode() {
  try {
    require.resolve('@tailwindcss/node')
    return true
  } catch {
    return false
  }
}
