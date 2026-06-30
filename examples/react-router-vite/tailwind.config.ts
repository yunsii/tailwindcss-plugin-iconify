import process from 'node:process'

import { icons } from '@iconcat/tailwind'

import type { Config } from 'tailwindcss'

import iconcatIcons from './iconcat.icons'

const isProduction = process.env.NODE_ENV === 'production'

const config: Config = {
  content: [
    './index.html',
    './src/**/*.{ts,tsx}',
    '../../fixtures/example-fixtures/src/**/*.{ts,tsx}',
  ],
  plugins: isProduction ? [] : [icons(iconcatIcons.tailwind)],
}

export default config
