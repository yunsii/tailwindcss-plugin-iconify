import process from 'node:process'

import { icons } from '@iconcat/tailwind/plugin'

import type { Config } from 'tailwindcss'

const isProduction = process.env.NODE_ENV === 'production'
const isIconcatConfigLoad = process.env.ICONCAT_TAILWIND_CONFIG === '1'

const config: Config = {
  content: [
    './index.html',
    './src/**/*.{ts,tsx}',
    '../../fixtures/example-fixtures/src/**/*.{ts,tsx}',
  ],
  plugins: isProduction && !isIconcatConfigLoad
    ? []
    : [
        icons({
          static: {
            'line-md': '*',
            'mdi-light': '*',
          },
        }),
      ],
}

export default config
