import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import process from 'node:process'

import {
  getIconcatManifestFiles,
  resolveManifestFile,
} from './manifest'

import type {
  IconcatCSSManifest,
  ReadIconcatManifestOptions,
} from './manifest'

export {
  getIconcatAllowlistCSSHrefsForIcons,
  getIconcatAllowlistCSSHrefsFromManifest,
  getIconcatAllowlistManifestFiles,
  getIconcatCSSHref,
  getIconcatCSSHrefs,
  getIconcatCSSHrefsFromManifest,
  getIconcatEntryCSSHref,
  getIconcatManifestFiles,
  getIconcatPageCSSFiles,
  getIconcatPageCSSFilesFromManifest,
  getIconcatPageCSSHrefs,
  getIconcatPageCSSHrefsFromManifest,
  getIconcatPriorityCSSHrefs,
  getIconcatPriorityCSSHrefsFromManifest,
  hasIconcatPageEntryInManifest,
  joinPublicPath,
  normalizeIconcatRoutePath,
  readIconcatManifestSync,
  resolveIconcatPageEntryFromManifest,
  resolveIconcatPageEntryFromManifestOrThrow,
  resolveManifestFile,
} from './manifest'
export type {
  IconcatCSSAllowlistManifest,
  IconcatCSSManifest,
  IconcatCSSManifestEntry,
  IconcatCSSManifestFile,
  IconcatPageRoute,
  ReadIconcatManifestOptions,
} from './manifest'

export interface InstallIconcatCSSOptions extends ReadIconcatManifestOptions {
  sourceDir?: string
  targetDir: string
}

export async function readIconcatManifest(
  options: ReadIconcatManifestOptions = {},
) {
  const manifestFile = resolveManifestFile(options)
  return JSON.parse(await readFile(manifestFile, 'utf8')) as IconcatCSSManifest
}

export async function installIconcatCSS(
  options: InstallIconcatCSSOptions,
) {
  const cwd = options.cwd || process.cwd()
  const manifest = await readIconcatManifest(options)
  const sourceDir = options.sourceDir || dirname(resolveManifestFile(options))
  const files = getIconcatManifestFiles(manifest)
  const installed = await Promise.all(files.map(async (file) => {
    const source = resolve(cwd, sourceDir, file)
    const target = resolve(cwd, options.targetDir, basename(file))

    await mkdir(dirname(target), { recursive: true })
    await atomicWriteFile(target, await readFile(source, 'utf8'))

    return {
      source,
      target,
    }
  }))

  const [first] = installed

  return {
    manifest,
    source: first?.source,
    target: first?.target,
    files: installed,
  }
}

async function atomicWriteFile(file: string, content: string) {
  const tempFile = `${file}.${process.pid}.${Date.now()}.tmp`
  await writeFile(tempFile, content)
  await rename(tempFile, file)
}

export {
  getConventionalNextAppRouterPageEntries,
  getNextAppRouterPageCSSFilesFromManifest as getIconcatNextAppRouterPageCSSFilesFromManifest,
  getNextAppRouterPageCSSHrefsFromManifest as getIconcatNextAppRouterPageCSSHrefsFromManifest,
  getNextAppRouterPageManifestEntries,
  getNextAppRouterRouteEntriesFromCandidates,
  isNextAppRouterPageEntry,
  isNextAppRouterParallelSlotEntry,
  resolveNextAppRouterAncestorEntries,
  resolveNextAppRouterPageEntries,
  resolveNextAppRouterPageRoute,
} from './next-app-router'
