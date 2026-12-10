export {
  defineIconcatCatalog,
  mergeCatalogIcons,
  normalizeCatalogIcons,
  normalizeCatalogIconSetMetadata,
  normalizeIconcatCatalog,
  normalizeIconClassNames,
} from './catalog'
export type {
  IconcatCatalog,
  IconcatCatalogIcons,
  IconcatCatalogIconSetMetadata,
  IconcatDiagnostic,
  IconcatDiagnosticSeverity,
  IconcatEntryCatalog,
  IconcatIconClassNames,
} from './catalog'

export {
  getIconNames,
  iconNameMapToCatalogIcons,
  parseDynamicIconValue,
  parseIconName,
} from './names'
export type { IconcatIconName, IconcatIconNameMap } from './names'
