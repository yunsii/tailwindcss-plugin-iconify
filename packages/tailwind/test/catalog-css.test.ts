import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'

import { writeIconCatalog } from '@iconcat/extractor'
import { resolve } from 'pathe'
import { describe, expect, it, vi } from 'vitest'

import type { IconcatCatalog } from '@iconcat/core'

import { createIconcatCSSArtifact } from '../src/catalog-css'
import { catalogIcons } from '../src/plugin'

interface TestGlobalManifest {
  files: {
    normal?: TestGlobalManifestFile
    priority?: TestGlobalManifestFile
  }
  mode?: string
}

interface TestGlobalManifestFile {
  file: string
  hash: string
  icons?: number
  priority?: boolean
}

describe('testing catalog plugin options', () => {
  it('passes catalog icons to Tailwind matchComponents values', () => {
    const plugin = catalogIcons({
      version: 1,
      icons: {
        'mdi-light': ['home'],
      },
    })
    const matchComponents = vi.fn()

    plugin.handler({ matchComponents } as never)

    expect(matchComponents).toHaveBeenCalledWith(
      {
        icon: expect.any(Function),
      },
      {
        values: {
          'mdi-light--home': expect.objectContaining({
            '--svg': expect.any(String),
          }),
        },
      },
    )
    const [components] = matchComponents.mock.calls[0]!
    expect(components.icon('mdi-light--home')).toEqual(
      expect.objectContaining({
        '--svg': expect.stringContaining('data:image/svg+xml'),
      }),
    )
  })

  it('writes global CSS artifacts split by priority and normal layers', async () => {
    const cwd = resolve(tmpdir(), `iconcat-global-css-${process.pid}`)
    await rm(cwd, { recursive: true, force: true })

    await createIconcatCSSArtifact({
      artifactMode: 'global',
      output: '.iconcat/iconcat.[hash].css',
      manifest: '.iconcat/manifest.json',
      publicPath: '/assets',
    }).write({
      cwd,
      catalog: {
        version: 1,
        icons: {
          'mdi-light': ['home', 'cog'],
        },
        entries: {
          'src/app/layout.tsx': {
            priority: true,
            icons: {
              'mdi-light': ['home'],
            },
          },
          'src/app/page.tsx': {
            icons: {
              'mdi-light': ['home'],
            },
          },
          'src/app/settings/page.tsx': {
            icons: {
              'mdi-light': ['cog'],
            },
          },
          'src/app/empty/page.tsx': {
            icons: {},
          },
        },
      },
    })

    const manifest = JSON.parse(
      await readFile(resolve(cwd, '.iconcat/manifest.json'), 'utf8'),
    ) as TestGlobalManifest
    const priorityFile = manifest.files.priority
    const normalFile = manifest.files.normal

    expect(manifest.mode).toBe('global')
    expect(priorityFile?.icons).toBe(1)
    expect(normalFile?.icons).toBe(1)
    expect(priorityFile?.file).toMatch(/^iconcat\.[a-f0-9]{10}\.css$/)
    expect(normalFile?.file).toMatch(/^iconcat\.[a-f0-9]{10}\.css$/)
    expect(priorityFile?.hash).not.toBe(normalFile?.hash)

    const priorityCSS = await readFile(resolve(cwd, '.iconcat', priorityFile!.file), 'utf8')
    const normalCSS = await readFile(resolve(cwd, '.iconcat', normalFile!.file), 'utf8')

    expect(priorityCSS).toContain('.icon-\\[mdi-light--home\\]')
    expect(normalCSS).not.toContain('.icon-\\[mdi-light--home\\]')
    expect(normalCSS).toContain('.icon-\\[mdi-light--cog\\]')

    const previewHtml = readFile(resolve(cwd, '.iconcat/icons.html'), 'utf8')
    await expect(previewHtml).rejects.toThrow()
  })

  it('writes catalog CSS with a custom class prefix', async () => {
    const cwd = resolve(tmpdir(), `iconcat-prefixed-css-${process.pid}`)
    await rm(cwd, { recursive: true, force: true })

    await createIconcatCSSArtifact({
      artifactMode: 'global',
      output: '.iconcat/iconcat.[hash].css',
      manifest: '.iconcat/manifest.json',
      publicPath: '/assets',
      prefix: 'i',
    }).write({
      cwd,
      catalog: {
        version: 1,
        icons: {
          'mdi-light': ['home'],
        },
      },
    })

    const manifest = JSON.parse(
      await readFile(resolve(cwd, '.iconcat/manifest.json'), 'utf8'),
    ) as TestGlobalManifest
    const normalFile = manifest.files.normal

    const css = await readFile(resolve(cwd, '.iconcat', normalFile!.file), 'utf8')

    expect(css).toContain('.i-\\[mdi-light--home\\]')
    expect(css).not.toContain('.icon-\\[mdi-light--home\\]')
  })

  it('splits mixed color modes within the same icon set prefix', async () => {
    const cwd = resolve(tmpdir(), `iconcat-mixed-mode-css-${process.pid}`)
    await rm(cwd, { recursive: true, force: true })

    await createIconcatCSSArtifact({
      artifactMode: 'global',
      output: '.iconcat/iconcat.[hash].css',
      manifest: '.iconcat/manifest.json',
      iconSets: {
        mixed: {
          prefix: 'mixed',
          icons: {
            colorable: {
              body: '<path fill="currentColor" d="M0 0h24v24H0z"/>',
            },
            fixed: {
              body: '<path fill="#ff0000" d="M0 0h12v24H0z"/><path fill="#00ff00" d="M12 0h12v24H12z"/>',
            },
          },
        },
      },
    }).write({
      cwd,
      catalog: {
        version: 1,
        icons: {
          mixed: ['colorable', 'fixed'],
        },
      },
    })

    const manifest = JSON.parse(
      await readFile(resolve(cwd, '.iconcat/manifest.json'), 'utf8'),
    ) as TestGlobalManifest
    const css = await readFile(resolve(cwd, '.iconcat', manifest.files.normal!.file), 'utf8')

    expect(css).toContain('.icon-\\[mixed--colorable\\]')
    expect(css).toContain('.icon-\\[mixed--fixed\\]')
    expect(css).toContain('mask-image: var(--svg)')
    expect(css).toContain('.icon-\\[mixed--fixed\\] {')
    expect(css).toContain('background-image:')
    expect(css).not.toContain('.icon-\\[mixed--fixed\\] {\n  --svg:')
  })

  it('writes explicit icon set source metadata to catalog output', async () => {
    const cwd = resolve(tmpdir(), `iconcat-icon-set-metadata-${process.pid}`)
    await rm(cwd, { recursive: true, force: true })
    await mkdir(resolve(cwd, 'src/app'), { recursive: true })
    await writeFile(resolve(cwd, 'src/app/page.tsx'), '<span className="icon-[brand--logo]" />')

    await writeIconCatalog({
      cwd,
      entries: ['src/app/page.tsx'],
      output: '.iconcat/catalog.json',
      bundler: {
        name: 'test',
        async bundle() {
          return {
            entries: [{
              file: 'src/app/page.tsx',
              modules: ['src/app/page.tsx'],
              name: 'src/app/page.tsx',
            }],
            modules: [{
              code: '<span className="icon-[brand--logo]" />',
              file: 'src/app/page.tsx',
            }],
          }
        },
      },
      extractors: {
        classPrefixes: ['icon'],
        iconSets: {
          brand: {
            icons: {
              logo: {},
            },
          },
        },
      },
      artifacts: [
        createIconcatCSSArtifact({
          artifactMode: 'global',
          output: '.iconcat/iconcat.[hash].css',
          manifest: '.iconcat/manifest.json',
          iconSets: {
            brand: {
              __iconcat: {
                path: 'src/assets/figma/brand/icons.json',
                source: 'figma',
              },
              prefix: 'brand',
              icons: {
                logo: {
                  body: '<path fill="currentColor" d="M0 0h24v24H0z"/>',
                },
              },
            },
          },
        }),
      ],
    })

    const catalog = JSON.parse(
      await readFile(resolve(cwd, '.iconcat/catalog.json'), 'utf8'),
    ) as {
      iconSets?: Record<string, { count?: number, path?: string, source?: string }>
    }

    expect(catalog.iconSets?.brand).toMatchObject({
      count: 1,
      icons: {
        prefix: 'brand',
        icons: {
          logo: {
            body: '<path fill="currentColor" d="M0 0h24v24H0z"/>',
          },
        },
      },
      path: 'src/assets/figma/brand/icons.json',
      source: 'figma',
    })
  })

  it('treats inline custom icon sets as local catalog metadata', async () => {
    const cwd = resolve(tmpdir(), `iconcat-inline-local-icon-set-${process.pid}`)
    await rm(cwd, { recursive: true, force: true })
    await mkdir(resolve(cwd, 'src/app'), { recursive: true })
    await writeFile(resolve(cwd, 'src/app/page.tsx'), '<span className="icon-[inline--logo]" />')

    await writeIconCatalog({
      cwd,
      entries: ['src/app/page.tsx'],
      output: '.iconcat/catalog.json',
      bundler: {
        name: 'test',
        async bundle() {
          return {
            entries: [{
              file: 'src/app/page.tsx',
              modules: ['src/app/page.tsx'],
              name: 'src/app/page.tsx',
            }],
            modules: [{
              code: '<span className="icon-[inline--logo]" />',
              file: 'src/app/page.tsx',
            }],
          }
        },
      },
      extractors: {
        classPrefixes: ['icon'],
        iconSets: {
          inline: {
            icons: {
              logo: {},
            },
          },
        },
      },
      artifacts: [
        createIconcatCSSArtifact({
          artifactMode: 'global',
          output: '.iconcat/iconcat.[hash].css',
          manifest: '.iconcat/manifest.json',
          iconSets: {
            inline: {
              prefix: 'inline',
              icons: {
                logo: {
                  body: '<path fill="currentColor" d="M0 0h24v24H0z"/>',
                },
              },
            },
          },
        }),
      ],
    })

    const manifest = JSON.parse(
      await readFile(resolve(cwd, '.iconcat/manifest.json'), 'utf8'),
    ) as TestGlobalManifest
    expect(manifest.files.normal).toEqual(expect.objectContaining({
      icons: 1,
    }))

    const css = await readFile(resolve(cwd, '.iconcat', manifest.files.normal!.file), 'utf8')
    expect(css).toContain('.icon-\\[inline--logo\\]')

    const catalog = JSON.parse(
      await readFile(resolve(cwd, '.iconcat/catalog.json'), 'utf8'),
    ) as {
      iconSets?: Record<string, { icons?: unknown, source?: string }>
    }

    expect(catalog.iconSets?.inline).toMatchObject({
      icons: {
        prefix: 'inline',
        icons: {
          logo: {
            body: '<path fill="currentColor" d="M0 0h24v24H0z"/>',
          },
        },
      },
      source: 'local',
    })
  })

  it('writes page CSS artifacts with global and page scoped styles', async () => {
    const cwd = resolve(tmpdir(), `iconcat-page-css-${process.pid}`)
    await rm(cwd, { recursive: true, force: true })

    await createIconcatCSSArtifact({
      artifactMode: 'page',
      output: '.iconcat/iconcat.[hash].css',
      manifest: '.iconcat/manifest.json',
      publicPath: '/assets',
    }).write({
      cwd,
      catalog: {
        version: 1,
        icons: {
          'mdi-light': ['home', 'cog', 'calendar'],
        },
        entries: {
          'src/app/layout.tsx': {
            scope: 'global',
            icons: {
              'mdi-light': ['home'],
            },
          },
          'src/app/page.tsx': {
            icons: {
              'mdi-light': ['home', 'cog'],
            },
          },
          'src/app/settings/page.tsx': {
            icons: {
              'mdi-light': ['calendar'],
            },
          },
        },
      },
    })

    const manifest = JSON.parse(
      await readFile(resolve(cwd, '.iconcat/manifest.json'), 'utf8'),
    ) as {
      global: TestGlobalManifestFile[]
      mode?: string
      pages: Record<string, TestGlobalManifestFile[]>
      pageRoutes?: Record<string, string>
      routes?: Record<string, string[]>
    }
    const [globalFile] = manifest.global
    const [pageFile] = manifest.pages['src/app/page.tsx']
    const [settingsFile] = manifest.pages['src/app/settings/page.tsx']

    expect(manifest.mode).toBe('page')
    expect(manifest.routes).toEqual({
      'src/app/page.tsx': [
        'src/app/layout.tsx',
        'src/app/page.tsx',
      ],
      'src/app/settings/page.tsx': [
        'src/app/layout.tsx',
        'src/app/settings/page.tsx',
      ],
    })
    expect(manifest.pageRoutes).toEqual({
      '/': 'src/app/page.tsx',
      '/settings': 'src/app/settings/page.tsx',
    })
    expect(globalFile).toEqual(expect.objectContaining({
      icons: 1,
      priority: true,
    }))
    expect(pageFile).toEqual(expect.objectContaining({
      icons: 1,
    }))
    expect(settingsFile).toEqual(expect.objectContaining({
      icons: 1,
    }))
    expect(globalFile.file).toMatch(/^iconcat\.[a-f0-9]{10}\.css$/)
    expect(pageFile.file).toMatch(/^iconcat\.[a-f0-9]{10}\.css$/)

    const globalCSS = await readFile(resolve(cwd, '.iconcat', globalFile.file), 'utf8')
    const pageCSS = await readFile(resolve(cwd, '.iconcat', pageFile.file), 'utf8')
    const settingsCSS = await readFile(resolve(cwd, '.iconcat', settingsFile.file), 'utf8')

    expect(globalCSS).toContain('.icon-\\[mdi-light--home\\]')
    expect(pageCSS).not.toContain('.icon-\\[mdi-light--home\\]')
    expect(pageCSS).toContain('.icon-\\[mdi-light--cog\\]')
    expect(settingsCSS).toContain('.icon-\\[mdi-light--calendar\\]')

    const previewHtml = readFile(resolve(cwd, '.iconcat/icons.html'), 'utf8')
    await expect(previewHtml).rejects.toThrow()
  })

  it('can explicitly write extracted icon previews', async () => {
    const customCwd = resolve(tmpdir(), `iconcat-preview-custom-${process.pid}`)
    await rm(customCwd, { recursive: true, force: true })

    await createIconcatCSSArtifact({
      artifactMode: 'global',
      output: '.iconcat/iconcat.[hash].css',
      manifest: '.iconcat/manifest.json',
      preview: 'icon-preview/extracted.html',
    }).write({
      cwd: customCwd,
      catalog: {
        version: 1,
        icons: {
          'mdi-light': ['home'],
        },
      },
    })

    const previewHtml = await readFile(resolve(customCwd, 'icon-preview/extracted.html'), 'utf8')
    expect(previewHtml).toContain('data-copy="icon-[mdi-light--home]"')
  })

  it('auto-promotes common Next App Router layout entries to global page CSS', async () => {
    const cwd = resolve(tmpdir(), `iconcat-page-common-layout-css-${process.pid}`)
    await rm(cwd, { recursive: true, force: true })

    await createIconcatCSSArtifact({
      artifactMode: 'page',
      output: '.iconcat/iconcat.[hash].css',
      manifest: '.iconcat/manifest.json',
      publicPath: '/assets',
    }).write({
      cwd,
      catalog: {
        version: 1,
        icons: {
          'mdi-light': ['home', 'chart-line', 'calendar'],
        },
        entries: {
          'src/app/layout.tsx': {
            icons: {
              'mdi-light': ['home'],
            },
          },
          'src/app/page.tsx': {
            icons: {
              'mdi-light': ['home', 'chart-line'],
            },
          },
          'src/app/settings/page.tsx': {
            icons: {
              'mdi-light': ['home', 'calendar'],
            },
          },
        },
      },
    })

    const manifest = JSON.parse(
      await readFile(resolve(cwd, '.iconcat/manifest.json'), 'utf8'),
    ) as {
      global: TestGlobalManifestFile[]
      pages: Record<string, TestGlobalManifestFile[]>
    }
    const [globalFile] = manifest.global
    const [homeFile] = manifest.pages['src/app/page.tsx']
    const [settingsFile] = manifest.pages['src/app/settings/page.tsx']

    expect(globalFile).toEqual(expect.objectContaining({
      icons: 1,
      priority: true,
    }))
    expect(manifest.pages['src/app/layout.tsx']).toBeUndefined()

    const globalCSS = await readFile(resolve(cwd, '.iconcat', globalFile.file), 'utf8')
    const homeCSS = await readFile(resolve(cwd, '.iconcat', homeFile.file), 'utf8')
    const settingsCSS = await readFile(resolve(cwd, '.iconcat', settingsFile.file), 'utf8')

    expect(globalCSS).toContain('.icon-\\[mdi-light--home\\]')
    expect(homeCSS).not.toContain('.icon-\\[mdi-light--home\\]')
    expect(homeCSS).toContain('.icon-\\[mdi-light--chart-line\\]')
    expect(settingsCSS).not.toContain('.icon-\\[mdi-light--home\\]')
    expect(settingsCSS).toContain('.icon-\\[mdi-light--calendar\\]')
  })

  it('keeps the main App Router page route alias when parallel slot pages share the same URL', async () => {
    const cwd = resolve(tmpdir(), `iconcat-page-parallel-slot-route-css-${process.pid}`)
    await rm(cwd, { recursive: true, force: true })

    await createIconcatCSSArtifact({
      artifactMode: 'page',
      output: '.iconcat/iconcat.[hash].css',
      manifest: '.iconcat/manifest.json',
      publicPath: '/assets',
    }).write({
      cwd,
      catalog: {
        version: 1,
        icons: {
          'mdi-light': ['chart-line', 'calendar'],
        },
        entries: {
          'src/app/dashboard/page.tsx': {
            icons: {
              'mdi-light': ['chart-line'],
            },
          },
          'src/app/dashboard/@analytics/page.tsx': {
            icons: {
              'mdi-light': ['calendar'],
            },
          },
        },
      },
    })

    const manifest = JSON.parse(
      await readFile(resolve(cwd, '.iconcat/manifest.json'), 'utf8'),
    ) as {
      pageRoutes?: Record<string, string>
    }

    expect(manifest.pageRoutes).toEqual({
      '/dashboard': 'src/app/dashboard/page.tsx',
    })
  })

  it('auto-promotes common Next App Router layout entries with compound pageExtensions', async () => {
    const cwd = resolve(tmpdir(), `iconcat-page-common-layout-page-extension-css-${process.pid}`)
    await rm(cwd, { recursive: true, force: true })

    await createIconcatCSSArtifact({
      artifactMode: 'page',
      output: '.iconcat/iconcat.[hash].css',
      manifest: '.iconcat/manifest.json',
      publicPath: '/assets',
    }).write({
      cwd,
      catalog: {
        version: 1,
        icons: {
          'mdi-light': ['home', 'chart-line', 'calendar'],
        },
        entries: {
          'src/app/layout.page.tsx': {
            icons: {
              'mdi-light': ['home'],
            },
          },
          'src/app/page.page.tsx': {
            icons: {
              'mdi-light': ['home', 'chart-line'],
            },
          },
          'src/app/settings/page.page.tsx': {
            icons: {
              'mdi-light': ['home', 'calendar'],
            },
          },
        },
      },
    })

    const manifest = JSON.parse(
      await readFile(resolve(cwd, '.iconcat/manifest.json'), 'utf8'),
    ) as {
      global: TestGlobalManifestFile[]
      pages: Record<string, TestGlobalManifestFile[]>
      pageRoutes?: Record<string, string>
      routes?: Record<string, string[]>
    }
    const [globalFile] = manifest.global
    const [homeFile] = manifest.pages['src/app/page.page.tsx']
    const [settingsFile] = manifest.pages['src/app/settings/page.page.tsx']

    expect(manifest.routes).toEqual({
      'src/app/page.page.tsx': [
        'src/app/layout.page.tsx',
        'src/app/page.page.tsx',
      ],
      'src/app/settings/page.page.tsx': [
        'src/app/layout.page.tsx',
        'src/app/settings/page.page.tsx',
      ],
    })
    expect(manifest.pageRoutes).toEqual({
      '/': 'src/app/page.page.tsx',
      '/settings': 'src/app/settings/page.page.tsx',
    })
    expect(globalFile).toEqual(expect.objectContaining({
      icons: 1,
      priority: true,
    }))
    expect(manifest.pages['src/app/layout.page.tsx']).toBeUndefined()

    const globalCSS = await readFile(resolve(cwd, '.iconcat', globalFile.file), 'utf8')
    const homeCSS = await readFile(resolve(cwd, '.iconcat', homeFile.file), 'utf8')
    const settingsCSS = await readFile(resolve(cwd, '.iconcat', settingsFile.file), 'utf8')

    expect(globalCSS).toContain('.icon-\\[mdi-light--home\\]')
    expect(homeCSS).not.toContain('.icon-\\[mdi-light--home\\]')
    expect(homeCSS).toContain('.icon-\\[mdi-light--chart-line\\]')
    expect(settingsCSS).not.toContain('.icon-\\[mdi-light--home\\]')
    expect(settingsCSS).toContain('.icon-\\[mdi-light--calendar\\]')
  })

  it('auto-promotes Next Pages Router _app entries to global page CSS', async () => {
    const cwd = resolve(tmpdir(), `iconcat-page-next-pages-app-css-${process.pid}`)
    await rm(cwd, { recursive: true, force: true })

    await createIconcatCSSArtifact({
      artifactMode: 'page',
      output: '.iconcat/iconcat.[hash].css',
      manifest: '.iconcat/manifest.json',
      publicPath: '/assets',
    }).write({
      cwd,
      catalog: {
        version: 1,
        icons: {
          'mdi-light': ['home', 'chart-line', 'calendar'],
        },
        entries: {
          'src/pages/_app.tsx': {
            icons: {
              'mdi-light': ['home'],
            },
          },
          'src/pages/index.tsx': {
            icons: {
              'mdi-light': ['home', 'chart-line'],
            },
          },
          'src/pages/settings/index.tsx': {
            icons: {
              'mdi-light': ['home', 'calendar'],
            },
          },
        },
      },
    })

    const manifest = JSON.parse(
      await readFile(resolve(cwd, '.iconcat/manifest.json'), 'utf8'),
    ) as {
      global: TestGlobalManifestFile[]
      pages: Record<string, TestGlobalManifestFile[]>
      pageRoutes?: Record<string, string>
    }
    const [globalFile] = manifest.global
    const [homeFile] = manifest.pages['src/pages/index.tsx']
    const [settingsFile] = manifest.pages['src/pages/settings/index.tsx']

    expect(globalFile).toEqual(expect.objectContaining({
      icons: 1,
      priority: true,
    }))
    expect(manifest.pageRoutes).toEqual({
      '/': 'src/pages/index.tsx',
      '/settings': 'src/pages/settings/index.tsx',
    })
    expect(manifest.pages['src/pages/_app.tsx']).toBeUndefined()

    const globalCSS = await readFile(resolve(cwd, '.iconcat', globalFile.file), 'utf8')
    const homeCSS = await readFile(resolve(cwd, '.iconcat', homeFile.file), 'utf8')
    const settingsCSS = await readFile(resolve(cwd, '.iconcat', settingsFile.file), 'utf8')

    expect(globalCSS).toContain('.icon-\\[mdi-light--home\\]')
    expect(homeCSS).not.toContain('.icon-\\[mdi-light--home\\]')
    expect(homeCSS).toContain('.icon-\\[mdi-light--chart-line\\]')
    expect(settingsCSS).not.toContain('.icon-\\[mdi-light--home\\]')
    expect(settingsCSS).toContain('.icon-\\[mdi-light--calendar\\]')
  })

  it('auto-promotes Next Pages Router _app entries with compound pageExtensions', async () => {
    const cwd = resolve(tmpdir(), `iconcat-page-next-pages-app-page-extension-css-${process.pid}`)
    await rm(cwd, { recursive: true, force: true })

    await createIconcatCSSArtifact({
      artifactMode: 'page',
      output: '.iconcat/iconcat.[hash].css',
      manifest: '.iconcat/manifest.json',
      publicPath: '/assets',
    }).write({
      cwd,
      catalog: {
        version: 1,
        icons: {
          'mdi-light': ['home', 'chart-line'],
        },
        entries: {
          'pages/_app.page.tsx': {
            icons: {
              'mdi-light': ['home'],
            },
          },
          'pages/index.page.tsx': {
            icons: {
              'mdi-light': ['home', 'chart-line'],
            },
          },
        },
      },
    })

    const manifest = JSON.parse(
      await readFile(resolve(cwd, '.iconcat/manifest.json'), 'utf8'),
    ) as {
      global: TestGlobalManifestFile[]
      pages: Record<string, TestGlobalManifestFile[]>
    }
    const [globalFile] = manifest.global
    const [homeFile] = manifest.pages['pages/index.page.tsx']

    expect(globalFile).toEqual(expect.objectContaining({
      icons: 1,
      priority: true,
    }))
    expect(manifest.pages['pages/_app.page.tsx']).toBeUndefined()

    const globalCSS = await readFile(resolve(cwd, '.iconcat', globalFile.file), 'utf8')
    const homeCSS = await readFile(resolve(cwd, '.iconcat', homeFile.file), 'utf8')

    expect(globalCSS).toContain('.icon-\\[mdi-light--home\\]')
    expect(homeCSS).not.toContain('.icon-\\[mdi-light--home\\]')
    expect(homeCSS).toContain('.icon-\\[mdi-light--chart-line\\]')
  })

  it('keeps non-common Next App Router layout entries page scoped', async () => {
    const cwd = resolve(tmpdir(), `iconcat-page-non-common-layout-css-${process.pid}`)
    await rm(cwd, { recursive: true, force: true })

    await createIconcatCSSArtifact({
      artifactMode: 'page',
      output: '.iconcat/iconcat.[hash].css',
      manifest: '.iconcat/manifest.json',
      publicPath: '/assets',
    }).write({
      cwd,
      catalog: {
        version: 1,
        icons: {
          'mdi-light': ['home', 'folder', 'chart-line', 'calendar'],
        },
        entries: {
          'src/app/layout.tsx': {
            icons: {
              'mdi-light': ['home'],
            },
          },
          'src/app/dashboard/layout.tsx': {
            icons: {
              'mdi-light': ['folder'],
            },
          },
          'src/app/dashboard/page.tsx': {
            icons: {
              'mdi-light': ['home', 'folder', 'chart-line'],
            },
          },
          'src/app/settings/page.tsx': {
            icons: {
              'mdi-light': ['home', 'calendar'],
            },
          },
        },
      },
    })

    const manifest = JSON.parse(
      await readFile(resolve(cwd, '.iconcat/manifest.json'), 'utf8'),
    ) as {
      global: TestGlobalManifestFile[]
      pages: Record<string, TestGlobalManifestFile[]>
    }
    const [globalFile] = manifest.global
    const [dashboardLayoutFile] = manifest.pages['src/app/dashboard/layout.tsx']
    const [dashboardFile] = manifest.pages['src/app/dashboard/page.tsx']

    const globalCSS = await readFile(resolve(cwd, '.iconcat', globalFile.file), 'utf8')
    const dashboardLayoutCSS = await readFile(resolve(cwd, '.iconcat', dashboardLayoutFile.file), 'utf8')
    const dashboardCSS = await readFile(resolve(cwd, '.iconcat', dashboardFile.file), 'utf8')

    expect(globalCSS).toContain('.icon-\\[mdi-light--home\\]')
    expect(dashboardLayoutCSS).toContain('.icon-\\[mdi-light--folder\\]')
    expect(dashboardCSS).not.toContain('.icon-\\[mdi-light--home\\]')
    expect(dashboardCSS).toContain('.icon-\\[mdi-light--chart-line\\]')
  })

  // Regression: per-entry work used to rescan every entry (O(entries²)); an
  // ~20k entry catalog took minutes. Linear work finishes in well under a second.
  it.each(['global', 'page'] as const)('writes %s CSS for a large catalog in linear time', async (artifactMode) => {
    const cwd = resolve(tmpdir(), `iconcat-large-${artifactMode}-css-${process.pid}`)
    await rm(cwd, { recursive: true, force: true })
    const names = ['home', 'cog', 'calendar', 'folder', 'chart-line', 'account']
    const entries: NonNullable<IconcatCatalog['entries']> = {
      'src/app/layout.tsx': { icons: { 'mdi-light': ['home'] } },
    }
    for (let index = 0; index < 20000; index++) {
      const file = index % 10 === 0
        ? `src/app/p${index}/page.tsx`
        : `src/components/c${index}.tsx`
      entries[file] = {
        icons: { 'mdi-light': [names[index % 5]!] },
        ...(index % 4000 === 0 ? { allowlistIcons: { 'mdi-light': ['account'] } } : {}),
      }
    }

    const startedAt = performance.now()
    await createIconcatCSSArtifact({
      artifactMode,
      output: '.iconcat/iconcat.[hash].css',
      manifest: '.iconcat/manifest.json',
      preview: true,
    }).write({
      cwd,
      catalog: { version: 1, icons: { 'mdi-light': names }, entries },
    })
    const elapsed = performance.now() - startedAt

    const manifest = JSON.parse(
      await readFile(resolve(cwd, '.iconcat/manifest.json'), 'utf8'),
    ) as { allowlist?: { files: Record<string, unknown>, icons: Record<string, string[]> } }
    expect(Object.keys(manifest.allowlist?.files || {})).toHaveLength(5)
    expect(Object.keys(manifest.allowlist?.icons || {})).toEqual(['mdi-light:account'])
    expect(elapsed).toBeLessThan(10000)
  }, 60000)
})
