import fse from 'fs-extra'

import type { IconSet } from '@iconify/tools'
import type { IconifyJSON } from '@iconify/types'

import {
  iconSetToPreviewSet,
  writeIconPreviewFile,
} from '../../../helpers/icon-preview'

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
  writeIconPreviewFile(
    path,
    iconSets.map((iconSet) => iconSetToPreviewSet(iconSet)),
    { fixedColorLabel: 'Fixed Figma colors' },
  )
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
