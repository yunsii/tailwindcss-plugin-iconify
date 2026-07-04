import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'

import { HomeLayout } from 'fumadocs-ui/layouts/home'

import { SiteBrand } from '../site-nav'
import { siteGithubUrl, siteLinks } from '../site-nav-config'
import { createDefaultSources } from './demo-data'
import { ProjectInspector } from './project-inspector'

import type { DemoFixtureFiles } from './demo-data'
import type { ProjectFile } from './types'

export const metadata = {
  title: 'Project Inspector - Iconcat',
  description: 'Preview generated Iconcat artifacts from a local project folder.',
}

export default async function InspectorPage() {
  const demoFixtures = await readDemoFixtures()
  const demoSources = createDefaultSources(demoFixtures)

  return (
    <HomeLayout
      className='inspector-page'
      githubUrl={siteGithubUrl}
      nav={{
        title: <SiteBrand />,
      }}
      links={siteLinks}
    >
      <ProjectInspector initialSources={demoSources} />
    </HomeLayout>
  )
}

async function readDemoFixtures(): Promise<DemoFixtureFiles> {
  const [page, global, localJson, figmaJson] = await Promise.all([
    readDemoFixtureMode('page'),
    readDemoFixtureMode('global'),
    readDemoJsonFixture('icons/local-demo/icons.json', 'local/icons.json'),
    readDemoJsonFixture('figma/figma-demo/icons.json', 'figma/figma-demo/icons.json'),
  ])

  return {
    global,
    json: [localJson, figmaJson],
    page,
  }
}

async function readDemoFixtureMode(mode: 'global' | 'page'): Promise<ProjectFile[]> {
  const directory = join(process.cwd(), '../../fixtures/icon-preview-demo', mode)
  const fileNames = await readdir(directory)
  const files = await Promise.all(
    fileNames
      .filter((fileName) =>
        fileName === 'manifest.json'
        || fileName === 'icons.html'
        || fileName.endsWith('.css'))
      .sort()
      .map(async (fileName) => ({
        path: `.iconcat/${fileName}`,
        text: await readFile(join(directory, fileName), 'utf8'),
      })),
  )

  return files
}

async function readDemoJsonFixture(path: string, fixturePath: string): Promise<ProjectFile> {
  return {
    path,
    text: await readFile(join(process.cwd(), '../../fixtures/icon-preview-demo', fixturePath), 'utf8'),
  }
}
