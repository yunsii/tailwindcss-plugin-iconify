import process from 'node:process'

import { createNextIconcatPublicPath } from '@iconcat/next'
import { createIconcatCSSArtifact } from '@iconcat/tailwind/catalog-css'
import { fromTailwindConfigSync } from '@iconcat/tailwind/config'
import { createEsbuildBundler, defineIconcatConfig } from 'iconcat'

const iconcatDir = '.iconcat'
const iconcatCSSPublicPath = createNextIconcatPublicPath({
  assetPrefix: process.env.NEXT_PUBLIC_ASSET_PREFIX,
})
const tailwind = fromTailwindConfigSync({
  env: {
    ICONCAT_TAILWIND_CONFIG: '1',
  },
})

if (!tailwind.icons) {
  throw new Error('Iconcat could not find @iconcat/tailwind icons() in Tailwind config.')
}

export default defineIconcatConfig({
  content: [
    'app/page.tsx',
    'app/inspector/**/*.{ts,tsx}',
    'components/**/*.{ts,tsx}',
  ],
  entries: [
    { file: 'app/layout.tsx', scope: 'global' },
  ],
  output: `${iconcatDir}/catalog.json`,
  extractors: {
    ...tailwind.icons.extractor,
    stringLiterals: false,
  },
  bundler: createEsbuildBundler({
    includeDeps: ['@iconcat/example-fixtures'],
  }),
  artifacts: [
    createIconcatCSSArtifact({
      ...tailwind.icons.css,
      artifactMode: 'global',
      clean: true,
      manifest: `${iconcatDir}/manifest.json`,
      output: `${iconcatDir}/iconcat.[hash].css`,
      publicPath: iconcatCSSPublicPath,
    }),
  ],
})
