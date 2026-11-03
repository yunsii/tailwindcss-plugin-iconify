import { mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'

import {
  iconcatDeferredCSSLoaderScript,
  loadIconcatDeferredCSS,
} from '@iconcat/adapter-utils/deferred-css'
import { JSDOM } from 'jsdom'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { IconcatCSSManifest } from '@iconcat/adapter-utils'
import type { ReactNode } from 'react'

import { prefixIconcatCSSLinks, prefixIconcatHref } from '../src/css-links'
import { createIconcatDocumentHead } from '../src/index'
import { placeIconcatStylesheetsBeforeNextCSS } from '../src/place-stylesheets'

import type { NextDocumentHead } from '../src/index'

const cwd = resolve(tmpdir(), `iconcat-next-document-head-${process.pid}`)

const splitManifest: IconcatCSSManifest = {
  version: 1,
  mode: 'global',
  files: {
    priority: { file: 'iconcat.p.css', href: '/iconcat/iconcat.p.css' },
    normal: {
      file: 'iconcat.n.css',
      href: '/iconcat/iconcat.n.css',
      split: {
        layout: { file: 'iconcat.l.css', href: '/iconcat/iconcat.l.css' },
        paint: { file: 'iconcat.x.css', href: '/iconcat/iconcat.x.css' },
      },
    },
  },
}

interface FakeHtmlContext {
  assetPrefix?: string
}

/**
 * Stands in for `next/document` Head; only `getCssLinks`, props and the
 * `HtmlContext` value (`this.context`) are used. Like Next, its own CSS href
 * is `${assetPrefix}/_next/${file}`.
 */
class FakeHead {
  context: FakeHtmlContext
  props: { nonce?: string }
  constructor(props: { nonce?: string }, context: FakeHtmlContext = {}) {
    this.props = props
    this.context = context
  }

  getCssLinks(): ReactNode[] {
    return [<link href={`${this.context.assetPrefix || ''}/_next/static/css/app.css`} key='app' rel='stylesheet' />]
  }
}

function renderHead(
  options: Parameters<typeof createIconcatDocumentHead>[1],
  props: { nonce?: string } = {},
  context?: FakeHtmlContext,
) {
  const IconcatHead = createIconcatDocumentHead(FakeHead as unknown as NextDocumentHead, {
    cwd,
    ...options,
  }) as unknown as new (props: { nonce?: string }, context?: FakeHtmlContext) => FakeHead

  return renderToStaticMarkup(<head>{new IconcatHead(props, context).getCssLinks()}</head>)
}

beforeAll(async () => {
  vi.stubEnv('NODE_ENV', 'production')
  await mkdir(resolve(cwd, '.iconcat'), { recursive: true })
  await writeFile(resolve(cwd, '.iconcat/manifest.json'), JSON.stringify(splitManifest))
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await rm(cwd, { recursive: true, force: true })
})

describe('createIconcatDocumentHead', () => {
  // React hoists `rel="preload"` links to the start of `<head>`.
  it('keeps loading the unsplit files without deferPaint', () => {
    expect(renderHead({})).toBe(
      '<head>'
      + '<link as="style" href="/iconcat/iconcat.p.css" rel="preload"/>'
      + '<link href="/iconcat/iconcat.p.css" rel="stylesheet"/>'
      + '<link href="/iconcat/iconcat.n.css" rel="stylesheet"/>'
      // Next's own CSS comes after Iconcat so project utilities win.
      + '<link href="/_next/static/css/app.css" rel="stylesheet"/>'
      + '</head>',
    )
  })

  it('blocks on layout CSS and defers paint CSS with a noscript fallback', () => {
    const html = renderHead({ deferPaint: true }, { nonce: 'n0nce' })

    expect(html).toBe(
      '<head>'
      + '<link as="style" href="/iconcat/iconcat.p.css" rel="preload"/>'
      + '<link as="style" href="/iconcat/iconcat.x.css" rel="preload"/>'
      + '<link href="/iconcat/iconcat.p.css" rel="stylesheet"/>'
      + '<link href="/iconcat/iconcat.l.css" rel="stylesheet"/>'
      // The paint stylesheet is inserted before this marker, after the layout
      // and before Next's own CSS.
      + '<noscript data-iconcat-paint="/iconcat/iconcat.x.css"><link href="/iconcat/iconcat.x.css" rel="stylesheet"/></noscript>'
      + `<script nonce="n0nce">${iconcatDeferredCSSLoaderScript}</script>`
      + '<link href="/_next/static/css/app.css" rel="stylesheet"/>'
      + '</head>',
    )
    // CSP: no inline event handlers.
    expect(html).not.toMatch(/\son[a-z]+=/i)
    expect(html).not.toContain('iconcat.n.css')
  })

  it('references an external loader script when deferPaintLoaderSrc is set', () => {
    const html = renderHead({ deferPaint: true, deferPaintLoaderSrc: '/iconcat/loader.js' })

    expect(html).toContain('<script async="" src="/iconcat/loader.js"></script>')
    expect(html).not.toContain('loadIconcatDeferredCSS')
  })
})

describe('createIconcatDocumentHead documentAssetPrefix', () => {
  const cdn = 'https://cdn.example.com/test123'

  it('prefixes every Iconcat href with the document assetPrefix, before Next CSS', () => {
    const html = renderHead(
      { deferPaint: true, documentAssetPrefix: true },
      { nonce: 'n0nce' },
      { assetPrefix: `${cdn}/` },
    )

    expect(html).toBe(
      '<head>'
      + `<link as="style" href="${cdn}/iconcat/iconcat.p.css" rel="preload"/>`
      + `<link as="style" href="${cdn}/iconcat/iconcat.x.css" rel="preload"/>`
      + `<link href="${cdn}/iconcat/iconcat.p.css" rel="stylesheet"/>`
      + `<link href="${cdn}/iconcat/iconcat.l.css" rel="stylesheet"/>`
      + `<noscript data-iconcat-paint="${cdn}/iconcat/iconcat.x.css"><link href="${cdn}/iconcat/iconcat.x.css" rel="stylesheet"/></noscript>`
      + `<script nonce="n0nce">${iconcatDeferredCSSLoaderScript}</script>`
      // FakeHead does not trim the slash; Next normalizes its config instead.
      + `<link href="${cdn}//_next/static/css/app.css" rel="stylesheet"/>`
      + '</head>',
    )
  })

  it('lets the loader insert the prefixed paint stylesheet after its layout', () => {
    const html = renderHead({ deferPaint: true, documentAssetPrefix: true }, {}, { assetPrefix: cdn })
    // With scripting enabled, `<noscript>` content stays text as in browsers,
    // and the inline loader in the rendered head runs.
    const dom = new JSDOM(`<!doctype html><html>${html}<body></body></html>`, { runScripts: 'dangerously' })
    const { document } = dom.window
    document.head.querySelector('script')!.remove()

    expect(Array.from(document.head.children).map((el) =>
      `${el.tagName.toLowerCase()}:${el.getAttribute('rel') ?? ''}:${el.getAttribute('href') ?? el.getAttribute('data-iconcat-paint')}`)).toEqual([
      `link:preload:${cdn}/iconcat/iconcat.p.css`,
      `link:preload:${cdn}/iconcat/iconcat.x.css`,
      `link:stylesheet:${cdn}/iconcat/iconcat.p.css`,
      `link:stylesheet:${cdn}/iconcat/iconcat.l.css`,
      `link:stylesheet:${cdn}/iconcat/iconcat.x.css`,
      `noscript::${cdn}/iconcat/iconcat.x.css`,
      `link:stylesheet:${cdn}/_next/static/css/app.css`,
    ])
  })

  it('keeps the output unchanged for an empty prefix or without the option', () => {
    const plain = renderHead({ deferPaint: true })

    expect(renderHead({ deferPaint: true, documentAssetPrefix: true }, {}, { assetPrefix: '' })).toBe(plain)
    expect(renderHead({ deferPaint: true, documentAssetPrefix: true }, {}, {})).toBe(plain)
    expect(renderHead({ deferPaint: true, documentAssetPrefix: true })).toBe(plain)
    // Without the option the context is ignored; only Next's own link moves.
    expect(renderHead({ deferPaint: true }, {}, { assetPrefix: cdn }))
      .toBe(plain.replace('/_next/static/css/app.css', `${cdn}/_next/static/css/app.css`))
  })
})

describe('prefixIconcatHref', () => {
  it('prefixes root-relative hrefs and trims trailing prefix slashes', () => {
    expect(prefixIconcatHref('/_next/static/iconcat/a.css', 'https://cdn.example.com/test123'))
      .toBe('https://cdn.example.com/test123/_next/static/iconcat/a.css')
    expect(prefixIconcatHref('/a.css', 'https://cdn.example.com/x//')).toBe('https://cdn.example.com/x/a.css')
    expect(prefixIconcatHref('/a.css', '/sub')).toBe('/sub/a.css')
  })

  it('leaves empty prefixes, absolute and protocol-relative hrefs alone', () => {
    expect(prefixIconcatHref('/a.css', '')).toBe('/a.css')
    expect(prefixIconcatHref('/a.css', undefined)).toBe('/a.css')
    expect(prefixIconcatHref('/a.css', '/')).toBe('/a.css')
    expect(prefixIconcatHref('https://other.example.com/a.css', 'https://cdn.example.com')).toBe('https://other.example.com/a.css')
    expect(prefixIconcatHref('//cdn.x/a.css', 'https://cdn.example.com')).toBe('//cdn.x/a.css')
    expect(prefixIconcatHref('a.css', 'https://cdn.example.com')).toBe('a.css')
  })

  it('keeps link flags when prefixing links', () => {
    expect(prefixIconcatCSSLinks([{ href: '/l.css' }, { deferred: true, href: '/x.css' }, { href: '/p.css', priority: true }], 'https://cdn'))
      .toEqual([
        { href: 'https://cdn/l.css' },
        { deferred: true, href: 'https://cdn/x.css' },
        { href: 'https://cdn/p.css', priority: true },
      ])
  })
})

interface FakeNode {
  attributes: Record<string, string>
  rel: string
  tag: string
}

/** Minimal `<head>` with the DOM surface the loader uses. */
function createFakeDocument(nodes: FakeNode[]) {
  const wrap = (node: FakeNode) => ({
    getAttribute: (name: string) => node.attributes[name] ?? null,
    get href() {
      return node.attributes.href ?? ''
    },
    set href(value: string) {
      node.attributes.href = value
    },
    node,
    parentNode: {
      insertBefore: (inserted: { node: FakeNode }, before: { node: FakeNode }) => {
        nodes.splice(nodes.indexOf(before.node), 0, inserted.node)
      },
    },
    get rel() {
      return node.rel
    },
    set rel(value: string) {
      node.rel = value
    },
  })

  return {
    createElement: () => wrap({ attributes: {}, rel: '', tag: 'link' }),
    getElementsByTagName: (tag: string) => nodes.filter((node) => node.tag === tag).map(wrap),
    head: {
      appendChild: (inserted: { node: FakeNode }) => {
        nodes.push(inserted.node)
      },
    },
  }
}

function describeNodes(nodes: FakeNode[]) {
  return nodes.map((node) => `${node.tag}:${node.rel}:${node.attributes.href ?? node.attributes['data-iconcat-paint']}`)
}

describe('deferred CSS loader', () => {
  const link = (rel: string, href: string): FakeNode => ({ attributes: { href }, rel, tag: 'link' })
  const marker = (href: string): FakeNode => ({ attributes: { 'data-iconcat-paint': href }, rel: '', tag: 'noscript' })

  it('runs as a self-contained script and inserts paint right after its layout', () => {
    const nodes = [
      link('preload', '/x.css'),
      link('stylesheet', '/app.css'),
      link('stylesheet', '/l.css'),
      marker('/x.css'),
      link('stylesheet', '/later.css'),
    ]
    const doc = createFakeDocument(nodes)

    // eslint-disable-next-line no-new-func
    new Function('document', iconcatDeferredCSSLoaderScript)(doc)
    // eslint-disable-next-line no-new-func
    new Function('document', iconcatDeferredCSSLoaderScript)(doc)

    expect(describeNodes(nodes)).toEqual([
      'link:preload:/x.css',
      'link:stylesheet:/app.css',
      'link:stylesheet:/l.css',
      'link:stylesheet:/x.css',
      'noscript::/x.css',
      'link:stylesheet:/later.css',
    ])
  })

  it('appends hrefs without a marker and skips loaded stylesheets', () => {
    const nodes = [link('stylesheet', '/l.css'), marker('/x.css')]
    const doc = createFakeDocument(nodes)

    loadIconcatDeferredCSS(doc, ['/x.css', '/y.css'])
    loadIconcatDeferredCSS(doc, ['/x.css', '/y.css'])

    expect(describeNodes(nodes)).toEqual([
      'link:stylesheet:/l.css',
      'link:stylesheet:/x.css',
      'noscript::/x.css',
      'link:stylesheet:/y.css',
    ])
  })
})

/** CSS shaped like the real outputs: icon rules vs project utilities. */
const cssByHref: Record<string, string> = {
  '/_next/static/css/app.css': '.size-5{width:1.25rem;height:1.25rem}.inline{display:inline}',
  '/iconcat/iconcat.p.css': '.i-p{display:inline-block;width:1em;height:1em}',
  '/iconcat/iconcat.n.css': '.i-x{display:inline-block;width:1em;height:1em;background-color:currentColor;--svg:url(x)}',
  '/iconcat/iconcat.l.css': '.i-x{display:inline-block;width:1em;height:1em}',
  '/iconcat/iconcat.x.css': '.i-x{background-color:currentColor;--svg:url(x)}',
}

/**
 * Computed style of `<span class="i-x size-5 inline">` with the rendered head,
 * each stylesheet link replaced by its CSS in the same position. Deferred
 * paint CSS (inside `<noscript>`) is included where the loader puts it.
 */
function computeIconStyle(headHTML: string) {
  const html = headHTML
    .replace(/<script[^>]*>[\s\S]*?<\/script>/g, '')
    .replace(/<noscript[^>]*>([\s\S]*?)<\/noscript>/g, '$1')
    .replace(/<link href="([^"]+)" rel="stylesheet"\/>/g, (_, href: string) => `<style>${cssByHref[href]}</style>`)
  const dom = new JSDOM(`<!doctype html><html>${html}<body><span class="i-x size-5 inline"></span></body></html>`)
  const style = dom.window.getComputedStyle(dom.window.document.querySelector('span')!)
  return { display: style.display, height: style.height, width: style.width }
}

describe('cascade against project utilities', () => {
  // 1em resolves to 16px, the `size-5` utility to 20px.
  const utilitiesWin = { display: 'inline', height: '20px', width: '20px' }

  it('lets same-specificity utilities override icon size (unsplit)', () => {
    expect(computeIconStyle(renderHead({}))).toEqual(utilitiesWin)
  })

  it('lets same-specificity utilities override icon size (deferPaint)', () => {
    expect(computeIconStyle(renderHead({ deferPaint: true }))).toEqual(utilitiesWin)
  })

  it('detects the wrong order: icon CSS after Next CSS wins', () => {
    const wrongOrder = '<head>'
      + '<link href="/_next/static/css/app.css" rel="stylesheet"/>'
      + '<link href="/iconcat/iconcat.n.css" rel="stylesheet"/>'
      + '</head>'

    expect(computeIconStyle(wrongOrder)).toEqual({ display: 'inline-block', height: '16px', width: '16px' })
  })
})

describe('placeIconcatStylesheetsBeforeNextCSS', () => {
  function headOrder(dom: JSDOM) {
    return Array.from(dom.window.document.head.children).map((el) =>
      `${el.tagName.toLowerCase()}:${el.getAttribute('href') ?? el.getAttribute('data-n-href') ?? ''}`)
  }

  it('moves stylesheets appended by client-side navigation before Next CSS', () => {
    // next/head appends new tags at the end of <head> on client navigation.
    const dom = new JSDOM('<!doctype html><html><head>'
      + '<link rel="stylesheet" href="/iconcat/global.css">'
      + '<link rel="stylesheet" href="/_next/app.css" data-n-g="">'
      + '<noscript data-n-css=""></noscript>'
      + '<style data-n-href="/_next/page.css"></style>'
      + '<link rel="stylesheet" href="/iconcat/page.l.css" data-next-head="">'
      + '<link rel="stylesheet" href="/iconcat/page.x.css">'
      + '</head><body></body></html>')

    placeIconcatStylesheetsBeforeNextCSS(dom.window.document, ['/iconcat/page.l.css', '/iconcat/page.x.css'])

    expect(headOrder(dom)).toEqual([
      'link:/iconcat/global.css',
      'link:/iconcat/page.l.css',
      'link:/iconcat/page.x.css',
      'link:/_next/app.css',
      'noscript:',
      'style:/_next/page.css',
    ])
  })

  it('leaves server-rendered order alone', () => {
    const markup = '<!doctype html><html><head>'
      + '<link rel="stylesheet" href="/iconcat/page.l.css">'
      + '<link rel="stylesheet" href="/_next/app.css" data-n-g="">'
      + '</head><body></body></html>'
    const dom = new JSDOM(markup)
    const before = headOrder(dom)

    placeIconcatStylesheetsBeforeNextCSS(dom.window.document, ['/iconcat/page.l.css'])

    expect(headOrder(dom)).toEqual(before)
  })
})
