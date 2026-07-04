import { inspectProjectFiles } from './project-data'

import type {
  InspectorSource,
  ProjectFile,
} from './types'

const demoSharedFiles: ProjectFile[] = [
  {
    path: 'package.json',
    text: JSON.stringify({
      scripts: {
        extract: 'iconcat extract',
      },
    }, null, 2),
  },
  {
    path: 'iconcat.config.ts',
    text: 'export default defineIconcatConfig({ entries: [{ name: "src/app/page.tsx", file: "src/app/page.tsx" }] })',
  },
]

export interface DemoFixtureFiles {
  global: ProjectFile[]
  json: ProjectFile[]
  page: ProjectFile[]
}

export function createDefaultSources(fixtures: DemoFixtureFiles): InspectorSource[] {
  return [
    {
      id: 'demo-page',
      inspection: inspectProjectFiles('Demo project', createDemoProjectFiles(fixtures.page, fixtures.json)),
      title: 'Page demo',
    },
    {
      id: 'demo-global',
      inspection: inspectProjectFiles('Demo project', createDemoProjectFiles(fixtures.global, fixtures.json)),
      title: 'Global demo',
    },
  ]
}

export function createDemoProjectFiles(files: ProjectFile[], jsonFiles: ProjectFile[]) {
  return [
    ...demoSharedFiles,
    ...files,
    ...jsonFiles,
  ]
}
