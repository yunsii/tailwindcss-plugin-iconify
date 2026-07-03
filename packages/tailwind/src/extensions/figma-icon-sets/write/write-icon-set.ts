import fse from 'fs-extra'

import type { IconSet } from '@iconify/tools'
import type { IconifyJSON } from '@iconify/types'

import type { CalcWritableIconSetBaseOptions } from './writable-icon-set'

export type WriteIconSetStatus = 'initialized' | 'updated' | 'unchanged'

export interface WriteIconSetOptions extends Pick<CalcWritableIconSetBaseOptions, 'mode'> {
  prevIconSet: IconSet | null
  writeIconSet: IconSet
  addedIconNames: string[]
  updatedIconNames: string[]
  removedIconNames: string[]
  targetIconsJsonDir: string
  targetIconsJsonPath: string
}

export interface WriteIconSetResult {
  prefix: string
  status: WriteIconSetStatus
  total: number
  addedIconNames: string[]
  updatedIconNames: string[]
  removedIconNames: string[]
}

export function writeIconSet(options: WriteIconSetOptions): WriteIconSetResult {
  const { prevIconSet, writeIconSet, addedIconNames, updatedIconNames, removedIconNames, targetIconsJsonDir, targetIconsJsonPath, mode } = options

  const result: Omit<WriteIconSetResult, 'status'> = {
    prefix: writeIconSet.prefix,
    total: writeIconSet.count(),
    addedIconNames,
    updatedIconNames,
    removedIconNames,
  }

  const unchanged = hasUnchangedIconContent(options)
  const status: WriteIconSetStatus = !prevIconSet
    ? 'initialized'
    : unchanged
      ? 'unchanged'
      : 'updated'

  writeStableJson(targetIconsJsonPath, normalizeIconifyJSON(writeIconSet.export()))

  return { ...result, status }
}

export function writeIconPreview(path: string, iconSets: IconSet[]) {
  writeTextIfChanged(path, renderIconPreview(iconSets))
}

function hasUnchangedIconContent(options: Pick<WriteIconSetOptions, 'prevIconSet' | 'addedIconNames' | 'updatedIconNames' | 'removedIconNames' | 'mode'>) {
  const { prevIconSet, addedIconNames, updatedIconNames, removedIconNames, mode } = options
  return (
    !!prevIconSet
    && !addedIconNames.length
    && !updatedIconNames.length
    && (mode === 'incremental-update' || !removedIconNames.length)
  )
}

function normalizeIconifyJSON(iconSet: IconifyJSON): IconifyJSON {
  const {
    aliases,
    chars,
    icons,
    lastModified: _lastModified,
    not_found: notFound,
    prefix,
    ...rest
  } = iconSet

  return {
    prefix,
    ...sortRecord(rest),
    ...(icons ? { icons: sortRecord(icons) } : {}),
    ...(aliases ? { aliases: sortRecord(aliases) } : {}),
    ...(chars ? { chars: sortRecord(chars) } : {}),
    ...(notFound ? { not_found: [...notFound].sort() } : {}),
  } as IconifyJSON
}

function sortRecord<T>(record: Record<string, T>): Record<string, T> {
  return Object.fromEntries(
    Object.entries(record)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => [key, normalizeJsonValue(value) as T]),
  ) as Record<string, T>
}

function normalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeJsonValue)
  }
  if (value && typeof value === 'object') {
    return sortRecord(value as Record<string, unknown>)
  }
  return value
}

function writeStableJson(path: string, value: IconifyJSON) {
  writeTextIfChanged(path, `${JSON.stringify(value, null, 2)}\n`)
}

function writeTextIfChanged(path: string, content: string) {
  if (fse.existsSync(path) && fse.readFileSync(path, 'utf8') === content) {
    return
  }
  fse.writeFileSync(path, content)
}

function renderIconPreview(iconSets: IconSet[]) {
  const sections = iconSets.map((iconSet) => {
    const names = iconSet.list(['icon', 'variation', 'alias']).sort()
    const recolorableNames = names.filter((name) => !isColorLockedIcon(iconSet, name))
    const fixedColorNames = names.filter((name) => isColorLockedIcon(iconSet, name))
    const groups = [
      renderIconPreviewGroup(iconSet, 'Supports color', recolorableNames),
      renderIconPreviewGroup(iconSet, 'Fixed Figma colors', fixedColorNames),
    ].filter(Boolean).join('\n')

    return [
      `      <section class="icon-set" data-prefix="${escapeHtml(iconSet.prefix)}">`,
      '        <div class="section-heading">',
      `          <h2>${escapeHtml(iconSet.prefix)}</h2>`,
      `          <span>${names.length} icons</span>`,
      '        </div>',
      groups,
      '      </section>',
    ].join('\n')
  }).join('\n')

  const total = iconSets.reduce((sum, iconSet) => sum + iconSet.count(), 0)
  const title = iconSets.length === 1
    ? `${iconSets[0].prefix} icon preview`
    : 'Icon sets preview'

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

function renderIconPreviewGroup(iconSet: IconSet, label: string, names: string[]) {
  if (!names.length) {
    return ''
  }

  const cards = names.map((name) => {
    const svg = iconSet.toSVG(name)?.toString() || ''
    const className = `${iconSet.prefix}:${name}`

    return [
      `          <article class="icon-card" data-name="${escapeHtml(name)}" data-search="${escapeHtml(`${name} ${className}`)}">`,
      `            <button class="copy-button" type="button" data-copy="${escapeHtml(className)}" title="Copy ${escapeHtml(className)}">Copy</button>`,
      `            <div class="icon-preview" aria-hidden="true">${svg}</div>`,
      `            <div class="icon-name" title="${escapeHtml(name)}">${escapeHtml(name)}</div>`,
      `            <code>${escapeHtml(className)}</code>`,
      '          </article>',
    ].join('\n')
  }).join('\n')

  return [
    '        <section class="icon-group">',
    `          <h3 class="group-heading">${escapeHtml(label)} (${names.length})</h3>`,
    '          <div class="grid">',
    cards,
    '          </div>',
    '        </section>',
  ].join('\n')
}

function isColorLockedIcon(iconSet: IconSet, name: string) {
  const body = iconSet.resolve(name, true)?.body || ''
  return hasColorLockedPaint(body)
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

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
