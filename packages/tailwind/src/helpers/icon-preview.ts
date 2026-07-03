import { dirname } from 'node:path'

import { IconSet } from '@iconify/tools'
import fse from 'fs-extra'

import type { IconifyJSON } from '@iconify/types'

export interface IconPreviewSet {
  prefix: string
  icons: IconPreviewIcon[]
}

export interface IconPreviewIcon {
  name: string
  svg: string
  body?: string
  code?: string
  searchText?: string
  meta?: string[]
}

export interface RenderIconPreviewOptions {
  title?: string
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
      renderIconPreviewGroup(iconSet, 'Supports color', recolorableIcons),
      renderIconPreviewGroup(iconSet, 'Fixed Figma colors', fixedColorIcons),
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
    '    .icon-meta { overflow: hidden; color: var(--muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }',
    '    code { overflow: hidden; color: var(--muted); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }',
    '    .copy-button { position: absolute; inset-block-start: 8px; inset-inline-end: 8px; border: 1px solid var(--border); border-radius: 6px; background: var(--panel); color: var(--muted); cursor: pointer; font: inherit; font-size: 12px; padding: 3px 7px; }',
    '    .copy-button:hover { border-color: var(--accent); color: var(--accent); }',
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
    '    const colorButtons = [...document.querySelectorAll("[data-color]")];',
    '    const customColor = document.querySelector("#custom-color");',
    '    const visibleCount = document.querySelector("#visible-count");',
    '    colorButtons.forEach((button) => {',
    '      button.addEventListener("click", () => setPreviewColor(button.dataset.color, button));',
    '    });',
    '    customColor.addEventListener("input", () => setPreviewColor(customColor.value));',
    '    search.addEventListener("input", () => {',
    '      const query = search.value.trim().toLowerCase();',
    '      let visible = 0;',
    '      for (const card of cards) {',
    '        const matched = !query || card.dataset.search.toLowerCase().includes(query);',
    '        card.hidden = !matched;',
    '        if (matched) visible += 1;',
    '      }',
    '      visibleCount.textContent = String(visible);',
    '    });',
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
    const code = icon.code || className
    const meta = icon.meta || []
    const metaTitle = meta.join(', ')
    const metaText = formatMeta(meta)
    const searchText = uniqueSearchParts([
      icon.name,
      className,
      code,
      icon.searchText,
      ...meta,
    ]).join(' ')

    return [
      `          <article class="icon-card" data-name="${escapeHtml(icon.name)}" data-search="${escapeHtml(searchText)}">`,
      `            <button class="copy-button" type="button" data-copy="${escapeHtml(code)}" title="Copy ${escapeHtml(code)}">Copy</button>`,
      `            <div class="icon-preview" aria-hidden="true">${icon.svg}</div>`,
      `            <div class="icon-name" title="${escapeHtml(icon.name)}">${escapeHtml(icon.name)}</div>`,
      `            <code>${escapeHtml(code)}</code>`,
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
  return hasColorLockedPaint(icon.body || '')
}

function hasColorLockedPaint(body: string) {
  const paintAttributePattern = /\b(?:fill|stroke)="([^"]+)"/gi
  for (const match of body.matchAll(paintAttributePattern)) {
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
