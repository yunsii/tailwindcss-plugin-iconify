import type { InspectorDiagnostic } from './types'

export interface UnknownIconWarning {
  count: number
  files: Set<string>
  icon: string
  locations: string[]
}

interface UnknownIconWarningAccumulator extends UnknownIconWarning {
  locationSet: Set<string>
}

export function createUnknownIconWarnings(diagnostics: InspectorDiagnostic[]) {
  const warnings = new Map<string, UnknownIconWarningAccumulator>()

  for (const diagnostic of diagnostics) {
    if (diagnostic.code !== 'unknown-icon' || !diagnostic.icon) {
      continue
    }

    const warning = warnings.get(diagnostic.icon) || {
      count: 0,
      files: new Set<string>(),
      icon: diagnostic.icon,
      locations: [],
      locationSet: new Set<string>(),
    }
    const location = diagnostic.file
      ? `${diagnostic.file}${formatDiagnosticLocation(diagnostic)}`
      : diagnostic.message

    warning.count += 1
    if (diagnostic.file) {
      warning.files.add(diagnostic.file)
    }
    if (!warning.locationSet.has(location)) {
      warning.locationSet.add(location)
      warning.locations.push(location)
    }
    warnings.set(diagnostic.icon, warning)
  }

  return [...warnings.values()]
    .map(({ locationSet: _locationSet, ...warning }) => warning)
    .sort((a, b) => a.icon.localeCompare(b.icon))
}

function formatDiagnosticLocation(diagnostic: Pick<InspectorDiagnostic, 'column' | 'line'>) {
  if (diagnostic.line === undefined) {
    return ''
  }

  return diagnostic.column === undefined
    ? `:${diagnostic.line}`
    : `:${diagnostic.line}:${diagnostic.column}`
}
