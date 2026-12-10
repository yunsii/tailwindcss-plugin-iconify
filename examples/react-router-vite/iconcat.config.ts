import process from 'node:process'

import { reactRouter } from '@iconcat/presets'
import { createIconcatCSSArtifact } from '@iconcat/tailwind/catalog-css'
import { fromTailwindConfigSync } from '@iconcat/tailwind/config'
import { createEsbuildBundler, defineIconcatConfig } from 'iconcat'

const isPageMode = process.env.ICONCAT_MODE === 'page'
const iconcatDir = isPageMode ? '.iconcat/page-mode' : '.iconcat'
const reactRouterEntries = reactRouter().entries
const tailwind = fromTailwindConfigSync({
  env: {
    ICONCAT_TAILWIND_CONFIG: '1',
  },
})
if (!tailwind.icons) {
  throw new Error('Iconcat could not find @iconcat/tailwind icons() in Tailwind config.')
}

export default defineIconcatConfig({
  content: tailwind.content,
  ...(isPageMode
    ? {
        entries: [
          { file: 'src/App.tsx', scope: 'global' as const },
          ...reactRouterEntries.filter(
            (entry) => entry !== 'src/App.{js,jsx,ts,tsx}',
          ),
        ],
      }
    : {
        presets: [reactRouter()],
      }),
  output: `${iconcatDir}/catalog.json`,
  extractors: tailwind.icons.extractor,
  bundler: createEsbuildBundler({
    includeDeps: ['@iconcat/example-fixtures'],
  }),
  artifacts: [
    createIconcatCSSArtifact({
      ...tailwind.icons.css,
      artifactMode: isPageMode ? 'page' : 'global',
      output: `${iconcatDir}/iconcat.[hash].css`,
      manifest: `${iconcatDir}/manifest.json`,
    }),
  ],
})
