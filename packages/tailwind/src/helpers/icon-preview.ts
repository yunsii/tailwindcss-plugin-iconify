import { dirname } from 'node:path'

import {
  IconSet,
  isEmptyColor,
  parseColors,
  SVG,
} from '@iconify/tools'
import fse from 'fs-extra'

import type { IconifyJSON } from '@iconify/types'

export interface IconPreviewSet {
  prefix: string
  icons: IconPreviewIcon[]
}

export interface IconPreviewIcon {
  name: string
  svg: string
  aliases?: string[]
  allowlisted?: boolean
  body?: string
  code?: string
  entries?: string[]
  searchText?: string
  meta?: string[]
  pages?: string[]
  usedClasses?: string[]
}

export interface RenderIconPreviewOptions {
  fixedColorLabel?: string
  pages?: IconPreviewPage[]
  recolorableLabel?: string
  title?: string
}

export interface IconPreviewPage {
  label: string
  value: string
}

export function writeIconPreviewFile(
  path: string,
  iconSets: IconPreviewSet[],
  options: RenderIconPreviewOptions = {},
) {
  writeTextIfChanged(path, renderIconPreview(iconSets, options))
}

export function iconSetToPreviewSet(
  iconSet: IconSet,
  names = iconSet.list(['icon', 'variation', 'alias']),
): IconPreviewSet {
  return {
    prefix: iconSet.prefix,
    icons: [...names].sort().map((name) => {
      const svg = iconSet.toSVG(name)?.toString()
      if (!svg) {
        throw new Error(`Cannot render preview for "${iconSet.prefix}:${name}". Bad icon name?`)
      }

      return {
        name,
        svg,
        body: iconSet.resolve(name, true)?.body || '',
      }
    }),
  }
}

export function iconifyJsonToPreviewSet(
  prefix: string,
  iconSetJson: IconifyJSON,
  names: string[],
  mapIcon?: (icon: IconPreviewIcon) => IconPreviewIcon,
): IconPreviewSet {
  const iconSet = new IconSet(iconSetJson)
  const previewSet = iconSetToPreviewSet(iconSet, names)

  return {
    prefix,
    icons: mapIcon
      ? previewSet.icons.map(mapIcon)
      : previewSet.icons,
  }
}

function renderIconPreview(
  iconSets: IconPreviewSet[],
  options: RenderIconPreviewOptions,
) {
  const sections = iconSets.map((iconSet) => {
    const icons = [...iconSet.icons].sort((left, right) => left.name.localeCompare(right.name))
    const recolorableIcons = icons.filter((icon) => !isColorLockedIcon(icon))
    const fixedColorIcons = icons.filter(isColorLockedIcon)
    const groups = [
      renderIconPreviewGroup(
        iconSet,
        options.recolorableLabel || 'Supports color',
        recolorableIcons,
      ),
      renderIconPreviewGroup(
        iconSet,
        options.fixedColorLabel || 'Fixed colors',
        fixedColorIcons,
      ),
    ].filter(Boolean).join('\n')

    return [
      `      <section class="icon-set" data-prefix="${escapeHtml(iconSet.prefix)}">`,
      '        <div class="section-heading">',
      `          <h2>${escapeHtml(iconSet.prefix)}</h2>`,
      `          <span>${icons.length} icons</span>`,
      '        </div>',
      groups,
      '      </section>',
    ].join('\n')
  }).join('\n')

  const total = iconSets.reduce((sum, iconSet) => sum + iconSet.icons.length, 0)
  const pageControls = renderPageControls(options.pages || [])
  const title = options.title || (iconSets.length === 1
    ? `${iconSets[0].prefix} icon preview`
    : 'Icon sets preview')

  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    `  <title>${escapeHtml(title)}</title>`,
    '  <style>',
    '    :root { color-scheme: light dark; --bg: #f8fafc; --panel: #ffffff; --text: #111827; --muted: #6b7280; --border: #d1d5db; --accent: #2563eb; --preview-color: #111827; }',
    '    @media (prefers-color-scheme: dark) { :root { --bg: #111827; --panel: #1f2937; --text: #f9fafb; --muted: #9ca3af; --border: #374151; --accent: #60a5fa; --preview-color: #f9fafb; } }',
    '    * { box-sizing: border-box; }',
    '    body { margin: 0; background: var(--bg); color: var(--text); font: 14px/1.5 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }',
    '    header { position: sticky; top: 0; z-index: 1; border-bottom: 1px solid var(--border); background: color-mix(in srgb, var(--panel) 92%, transparent); backdrop-filter: blur(12px); }',
    '    .toolbar { display: grid; grid-template-columns: 1fr minmax(220px, 360px); gap: 16px; align-items: center; max-width: 1280px; margin: 0 auto; padding: 16px 24px 12px; }',
    '    .controls { display: flex; flex-wrap: wrap; gap: 8px; max-width: 1280px; margin: 0 auto; padding: 0 24px 16px; }',
    '    .page-filter { display: flex; flex-wrap: wrap; gap: 8px; max-width: 1280px; margin: 0 auto; padding: 0 24px 16px; }',
    '    .page-button, .copy-chip { border: 1px solid var(--border); border-radius: 6px; background: var(--panel); color: var(--text); cursor: pointer; font: inherit; font-size: 12px; padding: 4px 8px; }',
    '    .page-button[aria-pressed="true"], .copy-chip:hover { border-color: var(--accent); color: var(--accent); }',
    '    .color-button { width: 28px; height: 28px; border: 1px solid var(--border); border-radius: 999px; background: var(--swatch); cursor: pointer; padding: 0; }',
    '    .color-button[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: 2px; }',
    '    input[type="color"] { width: 40px; height: 28px; border: 1px solid var(--border); border-radius: 999px; background: var(--panel); cursor: pointer; padding: 2px; }',
    '    h1 { margin: 0; font-size: 20px; line-height: 1.2; }',
    '    .meta { margin-top: 4px; color: var(--muted); }',
    '    input { width: 100%; border: 1px solid var(--border); border-radius: 8px; background: var(--panel); color: var(--text); padding: 10px 12px; font: inherit; }',
    '    main { max-width: 1280px; margin: 0 auto; padding: 24px; }',
    '    .icon-set + .icon-set { margin-top: 28px; }',
    '    .section-heading { align-items: baseline; display: flex; flex-wrap: wrap; gap: 8px 12px; margin-bottom: 12px; }',
    '    h2 { margin: 0; font-size: 16px; line-height: 1.25; }',
    '    .section-heading span { color: var(--muted); }',
    '    .icon-group + .icon-group { margin-top: 18px; }',
    '    .group-heading { color: var(--muted); font-size: 12px; font-weight: 700; margin: 0 0 8px; text-transform: uppercase; }',
    '    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; }',
    '    .icon-card { position: relative; display: grid; gap: 10px; align-content: start; min-height: 156px; border: 1px solid var(--border); border-radius: 8px; background: var(--panel); padding: 14px; }',
    '    .icon-card[hidden] { display: none; }',
    '    .icon-preview { display: grid; place-items: center; min-height: 56px; color: var(--preview-color); }',
    '    .icon-preview svg { width: 36px; height: 36px; }',
    '    .icon-name { overflow: hidden; color: var(--text); font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }',
    '    .badge-row, .copy-row, .used-row { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }',
    '    .badge { border: 1px solid var(--border); border-radius: 999px; color: var(--muted); font-size: 11px; font-weight: 700; line-height: 1; padding: 4px 7px; text-transform: uppercase; }',
    '    .used-row { color: var(--muted); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }',
    '    .used-row span { overflow: hidden; max-width: 100%; text-overflow: ellipsis; white-space: nowrap; }',
    '    .icon-meta { overflow: hidden; color: var(--muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }',
    '    @media (max-width: 640px) { .toolbar { grid-template-columns: 1fr; padding: 14px 16px; } main { padding: 16px; } }',
    '  </style>',
    '</head>',
    '<body>',
    '  <header>',
    '    <div class="toolbar">',
    '      <div>',
    `        <h1>${escapeHtml(title)}</h1>`,
    `        <div class="meta"><span id="visible-count">${total}</span> / ${total} icons</div>`,
    '      </div>',
    '      <input id="search" type="search" placeholder="Search icons..." autocomplete="off">',
    '    </div>',
    pageControls,
    '    <div class="controls" aria-label="Preview color">',
    '      <button class="color-button" type="button" data-color="#111827" style="--swatch: #111827" aria-label="Preview in neutral" aria-pressed="true"></button>',
    '      <button class="color-button" type="button" data-color="#2563eb" style="--swatch: #2563eb" aria-label="Preview in blue" aria-pressed="false"></button>',
    '      <button class="color-button" type="button" data-color="#16a34a" style="--swatch: #16a34a" aria-label="Preview in green" aria-pressed="false"></button>',
    '      <button class="color-button" type="button" data-color="#dc2626" style="--swatch: #dc2626" aria-label="Preview in red" aria-pressed="false"></button>',
    '      <input id="custom-color" type="color" value="#7c3aed" aria-label="Custom preview color">',
    '    </div>',
    '  </header>',
    '  <main>',
    sections,
    '  </main>',
    '  <script>',
    '    const search = document.querySelector("#search");',
    '    const cards = [...document.querySelectorAll(".icon-card")];',
    '    const pageButtons = [...document.querySelectorAll("[data-page-filter]")];',
    '    const colorButtons = [...document.querySelectorAll("[data-color]")];',
    '    const customColor = document.querySelector("#custom-color");',
    '    const visibleCount = document.querySelector("#visible-count");',
    '    colorButtons.forEach((button) => {',
    '      button.addEventListener("click", () => setPreviewColor(button.dataset.color, button));',
    '    });',
    '    customColor.addEventListener("input", () => setPreviewColor(customColor.value));',
    '    pageButtons.forEach((button) => {',
    '      button.addEventListener("click", () => setPageFilter(button.dataset.pageFilter));',
    '    });',
    '    search.addEventListener("input", updateVisibleCards);',
    '    function updateVisibleCards() {',
    '      const query = search.value.trim().toLowerCase();',
    '      const page = document.documentElement.dataset.pageFilter || "all";',
    '      let visible = 0;',
    '      for (const card of cards) {',
    '        const searchMatched = !query || card.dataset.search.toLowerCase().includes(query);',
    '        const pages = (card.dataset.pages || "").split(" ").filter(Boolean);',
    '        const pageMatched = page === "all" || pages.includes(page);',
    '        const matched = searchMatched && pageMatched;',
    '        card.hidden = !matched;',
    '        if (matched) visible += 1;',
    '      }',
    '      visibleCount.textContent = String(visible);',
    '    }',
    '    function setPageFilter(page) {',
    '      document.documentElement.dataset.pageFilter = page;',
    '      for (const button of pageButtons) {',
    '        button.setAttribute("aria-pressed", button.dataset.pageFilter === page ? "true" : "false");',
    '      }',
    '      updateVisibleCards();',
    '    }',
    '    function setPreviewColor(value, activeButton) {',
    '      document.documentElement.style.setProperty("--preview-color", value);',
    '      for (const button of colorButtons) {',
    '        button.setAttribute("aria-pressed", button === activeButton ? "true" : "false");',
    '      }',
    '    }',
    '    document.addEventListener("click", async (event) => {',
    '      const button = event.target.closest("[data-copy]");',
    '      if (!button) return;',
    '      await copyText(button.dataset.copy);',
    '      const label = button.textContent;',
    '      button.textContent = "Copied";',
    '      setTimeout(() => { button.textContent = label; }, 900);',
    '    });',
    '    async function copyText(value) {',
    '      try {',
    '        await navigator.clipboard?.writeText(value);',
    '        return;',
    '      } catch {}',
    '      const input = document.createElement("textarea");',
    '      input.value = value;',
    '      input.style.position = "fixed";',
    '      input.style.opacity = "0";',
    '      document.body.append(input);',
    '      input.select();',
    '      document.execCommand("copy");',
    '      input.remove();',
    '    }',
    '  </script>',
    '</body>',
    '</html>',
    '',
  ].join('\n')
}

function renderIconPreviewGroup(
  iconSet: IconPreviewSet,
  label: string,
  icons: IconPreviewIcon[],
) {
  if (!icons.length) {
    return ''
  }

  const cards = icons.map((icon) => {
    const className = `${iconSet.prefix}:${icon.name}`
    const code = icon.code || getBracketClassName(iconSet.prefix, icon.name)
    const meta = icon.meta || []
    const metaTitle = meta.join(', ')
    const metaText = formatMeta(meta)
    const searchText = uniqueSearchParts([
      icon.name,
      className,
      code,
      ...getStaticClassNames(iconSet.prefix, icon),
      ...(icon.usedClasses || []),
      ...(icon.entries || []),
      ...(icon.pages || []),
      ...(icon.allowlisted ? ['allowlist', 'allowlisted'] : []),
      icon.searchText,
      ...meta,
    ]).join(' ')

    return [
      `          <article class="icon-card" data-name="${escapeHtml(icon.name)}" data-pages="${escapeHtml(getIconPages(icon).join(' '))}" data-search="${escapeHtml(searchText)}">`,
      `            <div class="icon-preview" aria-hidden="true">${icon.svg}</div>`,
      `            <div class="icon-name" title="${escapeHtml(icon.name)}">${escapeHtml(icon.name)}</div>`,
      ...(icon.allowlisted
        ? ['            <div class="badge-row"><span class="badge">Allowlisted</span></div>']
        : []),
      renderCopyRow([
        { label: 'Bracket', value: code },
        ...getStaticClassNames(iconSet.prefix, icon).map((value) => ({ label: 'Static', value })),
      ]),
      renderUsedClasses(icon.usedClasses || []),
      ...(metaText
        ? [`            <div class="icon-meta" title="${escapeHtml(metaTitle)}">${escapeHtml(metaText)}</div>`]
        : []),
      '          </article>',
    ].join('\n')
  }).join('\n')

  return [
    '        <section class="icon-group">',
    `          <h3 class="group-heading">${escapeHtml(label)} (${icons.length})</h3>`,
    '          <div class="grid">',
    cards,
    '          </div>',
    '        </section>',
  ].join('\n')
}

function renderPageControls(pages: IconPreviewPage[]) {
  if (!pages.length) {
    return ''
  }

  return [
    '    <div class="page-filter" aria-label="Page filter">',
    '      <button class="page-button" type="button" data-page-filter="all" aria-pressed="true">All</button>',
    ...pages.map((page) =>
      `      <button class="page-button" type="button" data-page-filter="${escapeHtml(page.value)}" aria-pressed="false">${escapeHtml(page.label)}</button>`),
    '    </div>',
  ].join('\n')
}

function renderCopyRow(items: Array<{ label: string, value: string }>) {
  const uniqueItems = [...new Map(items.map((item) => [item.value, item])).values()]

  return [
    '            <div class="copy-row">',
    ...uniqueItems.map((item) =>
      `              <button class="copy-chip" type="button" data-copy="${escapeHtml(item.value)}" title="Copy ${escapeHtml(item.value)}">${escapeHtml(item.label)}</button>`),
    '            </div>',
  ].join('\n')
}

function renderUsedClasses(usedClasses: string[]) {
  if (!usedClasses.length) {
    return ''
  }

  return [
    '            <div class="used-row" aria-label="Used classes">',
    ...usedClasses.map((className) => `              <span>${escapeHtml(className)}</span>`),
    '            </div>',
  ].join('\n')
}

function getBracketClassName(prefix: string, name: string) {
  return `icon-[${prefix}--${name}]`
}

function getStaticClassNames(prefix: string, icon: IconPreviewIcon) {
  return icon.aliases?.length
    ? icon.aliases
    : [`icon-${prefix}--${icon.name}`]
}

function getIconPages(icon: IconPreviewIcon) {
  return icon.entries?.includes('GLOBAL')
    ? ['global', ...(icon.pages || [])]
    : icon.pages || []
}

function formatMeta(meta: string[]) {
  if (meta.length <= 3) {
    return meta.join(', ')
  }

  return `${meta.slice(0, 3).join(', ')} +${meta.length - 3} more`
}

function uniqueSearchParts(parts: Array<string | undefined>) {
  return [...new Set(parts.filter(Boolean))]
}

function isColorLockedIcon(icon: IconPreviewIcon) {
  return hasColorLockedPaint(icon.svg || `<svg xmlns="http://www.w3.org/2000/svg">${icon.body || ''}</svg>`)
}

function hasColorLockedPaint(svgContent: string) {
  try {
    let colorLocked = false

    parseColors(new SVG(svgContent), {
      callback: (_attr, colorString, color) => {
        if (colorLocked || !color || isEmptyColor(color)) {
          return colorString
        }

        if (color.type !== 'current') {
          colorLocked = true
        }

        return colorString
      },
    })

    return colorLocked
  } catch {
    return hasColorLockedPaintFallback(svgContent)
  }
}

function hasColorLockedPaintFallback(svgContent: string) {
  const paintAttributePattern = /\b(?:fill|stroke)="([^"]+)"/gi
  for (const match of svgContent.matchAll(paintAttributePattern)) {
    const value = match[1].trim().toLowerCase()
    if (value !== 'none' && value !== 'currentcolor') {
      return true
    }
  }
  return false
}

function writeTextIfChanged(path: string, content: string) {
  if (fse.existsSync(path) && fse.readFileSync(path, 'utf8') === content) {
    return
  }
  fse.ensureDirSync(dirname(path))
  fse.writeFileSync(path, content)
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
