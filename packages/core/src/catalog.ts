export interface IconcatCatalog {
  version: 1
  icons: IconcatCatalogIcons
  entries?: Record<string, IconcatEntryCatalog>
  diagnostics?: IconcatDiagnostic[]
  iconSets?: Record<string, IconcatCatalogIconSetMetadata>
}

export type IconcatCatalogIcons = Record<string, string[]>

export interface IconcatCatalogIconSetMetadata {
  count?: number
  icons?: {
    height?: number
    icons?: Record<string, {
      body?: string
      height?: number
      width?: number
    }>
    prefix?: string
    width?: number
  }
  path?: string
  source?: 'figma' | 'iconify' | 'local'
}

export interface IconcatEntryCatalog {
  allowlistIcons?: IconcatCatalogIcons
  classNames?: IconcatIconClassNames
  icons: IconcatCatalogIcons
  modules?: string[]
  priority?: boolean
  scope?: IconcatEntryScope
}

export type IconcatIconClassNames = Record<string, string[]>

export type IconcatEntryScope = 'global' | 'page'

export type IconcatDiagnosticSeverity = 'warning' | 'error'

export interface IconcatDiagnostic {
  severity: IconcatDiagnosticSeverity
  message: string
  file?: string
  line?: number
  column?: number
}

export function defineIconcatCatalog(catalog: IconcatCatalog): IconcatCatalog {
  return normalizeIconcatCatalog(catalog)
}

export function normalizeIconcatCatalog(
  catalog: IconcatCatalog,
): IconcatCatalog {
  return {
    ...catalog,
    version: 1,
    icons: normalizeCatalogIcons(catalog.icons),
    diagnostics: catalog.diagnostics?.length
      ? [...catalog.diagnostics]
      : undefined,
    iconSets: catalog.iconSets
      ? normalizeCatalogIconSetMetadata(catalog.iconSets)
      : undefined,
    entries: catalog.entries
      ? Object.fromEntries(
          Object.entries(catalog.entries).map(([entryName, entry]) => [
            entryName,
            {
              ...entry,
              allowlistIcons: entry.allowlistIcons
                ? normalizeCatalogIcons(entry.allowlistIcons)
                : undefined,
              classNames: entry.classNames
                ? normalizeIconClassNames(entry.classNames)
                : undefined,
              icons: normalizeCatalogIcons(entry.icons),
              modules: entry.modules ? [...new Set(entry.modules)].sort() : undefined,
              priority: entry.priority || undefined,
              scope: entry.scope === 'global' ? 'global' : undefined,
            },
          ]),
        )
      : undefined,
  }
}

export function normalizeCatalogIconSetMetadata(
  iconSets: Record<string, IconcatCatalogIconSetMetadata>,
): Record<string, IconcatCatalogIconSetMetadata> {
  return Object.fromEntries(
    Object.entries(iconSets)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([prefix, metadata]) => [
        prefix,
        {
          count: metadata.count,
          icons: metadata.icons,
          path: metadata.path,
          source: metadata.source,
        },
      ]),
  )
}

export function normalizeIconClassNames(
  classNames: IconcatIconClassNames,
): IconcatIconClassNames {
  return Object.fromEntries(
    Object.entries(classNames)
      .filter(([, values]) => values.length > 0)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([icon, values]) => [icon, [...new Set(values)].sort()]),
  )
}

export function normalizeCatalogIcons(
  icons: IconcatCatalogIcons,
): IconcatCatalogIcons {
  return Object.fromEntries(
    Object.entries(icons)
      .filter(([, names]) => names.length > 0)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([prefix, names]) => [prefix, [...new Set(names)].sort()]),
  )
}

export function mergeCatalogIcons(
  ...items: Array<IconcatCatalogIcons | undefined>
): IconcatCatalogIcons {
  const merged: Record<string, Set<string>> = Object.create(null)

  items.forEach((icons) => {
    Object.entries(icons || {}).forEach(([prefix, names]) => {
      const bucket = merged[prefix] || (merged[prefix] = new Set())
      names.forEach((name) => bucket.add(name))
    })
  })

  return normalizeCatalogIcons(
    Object.fromEntries(
      Object.entries(merged).map(([prefix, names]) => [
        prefix,
        Array.from(names),
      ]),
    ),
  )
}
