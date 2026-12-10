import process from 'node:process'

import { icons } from '@iconcat/tailwind/plugin'

const isProduction = process.env.NODE_ENV === 'production'
const isIconcatConfigLoad = process.env.ICONCAT_TAILWIND_CONFIG === '1'

const config = {
  content: [
    './app/**/*.{ts,tsx,mdx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  plugins: isProduction && !isIconcatConfigLoad
    ? []
    : [
        icons({
          static: {
            'line-md': '*',
            'mdi': '*',
            'mdi-light': '*',
            'svg-spinners': '*',
          },
        }),
      ],
}

export default config
