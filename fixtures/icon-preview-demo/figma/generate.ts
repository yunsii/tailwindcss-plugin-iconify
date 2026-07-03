import process from 'node:process'
import { format } from 'node:util'

import { IconSet } from '@iconify/tools'
import { dirname, resolve } from 'pathe'

import { writeIconifyJSONs } from '../../../packages/tailwind/src/extensions/figma-icon-sets/write'

export const outputDir = dirname(new URL(import.meta.url).pathname)

const iconSet = new IconSet({
  prefix: 'figma-demo',
  lastModified: 1_700_000_000,
  icons: {
    'alert-triangle': {
      width: 24,
      height: 24,
      body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0ZM12 9v4m0 4h.01"/>',
    },
    'calendar-add': {
      width: 24,
      height: 24,
      body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M12 14v5m-2.5-2.5h5"/></g>',
    },
    'chevron-left': {
      width: 24,
      height: 24,
      body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m15 18-6-6 6-6"/>',
    },
    'copy-document': {
      width: 24,
      height: 24,
      body: '<g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2"><path d="M8 7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2Z"/><path d="M4 15V3a2 2 0 0 1 2-2h10"/></g>',
    },
    'dashboard-grid': {
      width: 24,
      height: 24,
      body: '<g fill="currentColor"><rect width="9" height="9" x="3" y="3" rx="2"/><rect width="9" height="9" x="14" y="3" rx="2"/><rect width="9" height="9" x="3" y="14" rx="2"/><rect width="9" height="9" x="14" y="14" rx="2"/></g>',
    },
    'figma-node-selected-state-extra-long-name': {
      width: 32,
      height: 32,
      body: '<g fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="18" x="7" y="7" rx="5"/><path d="M16 1v6m0 18v6M1 16h6m18 0h6"/></g>',
    },
    'figma-brand-hardcoded-fill': {
      width: 32,
      height: 32,
      body: '<g><rect width="32" height="32" fill="#0ea5e9" rx="8"/><path fill="#ffffff" d="M10 9h12v4H10z"/><path fill="#f97316" d="M10 15h7v8h-7z"/><circle cx="22" cy="21" r="3" fill="#22c55e"/></g>',
    },
    'figma-gradient-hardcoded': {
      width: 32,
      height: 32,
      body: '<defs><linearGradient id="figma-demo-gradient" x1="6" x2="26" y1="6" y2="26" gradientUnits="userSpaceOnUse"><stop stop-color="#ec4899"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs><path fill="url(#figma-demo-gradient)" d="M16 3 29 16 16 29 3 16z"/><path fill="#fef3c7" d="M16 10 22 16 16 22 10 16z"/>',
    },
    'loading-spinner': {
      width: 24,
      height: 24,
      body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2"><path opacity=".25" d="M12 2a10 10 0 1 0 10 10"/><path d="M12 2a10 10 0 0 1 10 10"/></g>',
    },
    'play-circle': {
      width: 24,
      height: 24,
      body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><circle cx="12" cy="12" r="10"/><path fill="currentColor" stroke="none" d="m10 8 6 4-6 4Z"/></g>',
    },
    'search-small': {
      width: 16,
      height: 16,
      body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.5" d="m11.25 11.25 3 3M7 12.5A5.5 5.5 0 1 1 7 1.5a5.5 5.5 0 0 1 0 11Z"/>',
    },
    'settings-sliders': {
      width: 24,
      height: 24,
      body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="11" cy="18" r="2" fill="currentColor"/></g>',
    },
    'star-filled': {
      width: 24,
      height: 24,
      body: '<path fill="currentColor" d="m12 2.5 2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.52l-5.88 3.09 1.12-6.55-4.76-4.64 6.58-.96Z"/>',
    },
    'video-camera': {
      width: 24,
      height: 24,
      body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 10l4.55-2.27A1 1 0 0 1 21 8.62v6.76a1 1 0 0 1-1.45.89L15 14M4 6h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"/>',
    },
  },
})

export function generateFigmaIconPreviewDemo() {
  writeIconifyJSONs([iconSet], {
    mode: 'full-update',
    outputDir,
  })

  return resolve(outputDir, 'icons.html')
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  process.stdout.write(format('Generated %s\n', generateFigmaIconPreviewDemo()))
}
