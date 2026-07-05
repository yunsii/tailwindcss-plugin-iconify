export interface BrowserDirectoryHandle {
  entries: () => AsyncIterableIterator<[string, BrowserFileHandle | BrowserDirectoryHandle]>
  kind: 'directory'
  name: string
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>
}

export interface BrowserFileHandle {
  getFile: () => Promise<File>
  kind: 'file'
  name: string
}

export interface ProjectFile {
  gzipBytes?: number
  path: string
  size: number
  text: string
}

export interface ProjectFileReadResult {
  diagnostics: InspectorDiagnostic[]
  files: ProjectFile[]
}

export interface InspectorDiagnostic {
  code?: 'artifact' | 'unknown-icon'
  column?: number
  file?: string
  icon?: string
  line?: number
  message: string
  severity: 'error' | 'info' | 'warning'
}

export interface CssArtifact {
  bytes?: number
  deferred?: boolean
  file: string
  gzipBytes?: number
  hash?: string
  href?: string
  icons?: number
  label: string
  pages?: string[]
  priority?: boolean
  text?: string
}

export interface IconCssRule {
  artifact: CssArtifact
  css: string
}

export interface InspectorIcon {
  allowlisted: boolean
  deferred: boolean
  colorMode: 'fixed' | 'recolorable' | 'unknown'
  copies: string[]
  entries: string[]
  id: string
  name: string
  pages: string[]
  prefix: string
  searchIndex: string
  searchText: string
  source: string
  svg?: string
  svgDataUri?: string
  svgImageValue?: string
  svgImageUri?: string
  usedClasses: string[]
}

export interface IconSurface {
  id: string
  icons: InspectorIcon[]
  kind: 'figma' | 'local' | 'third-party'
  path: string
  scope: 'extracted' | 'library'
  title: string
}

export interface PageUsage {
  entry: string
  files: CssArtifact[]
  route: string
}

export interface ProjectInspection {
  artifacts: CssArtifact[]
  diagnostics: InspectorDiagnostic[]
  filesRead: number
  generateCommand: string
  iconCount: number
  mode: 'catalog' | 'global' | 'page' | 'unknown'
  name: string
  pages: PageUsage[]
  surfaces: IconSurface[]
}

export type DemoMode = 'global' | 'page'

export interface InspectorSource {
  id: string
  inspection: ProjectInspection
  title: string
}

export interface IconifyJson {
  height?: number
  icons?: Record<string, {
    body?: string
    height?: number
    width?: number
  }>
  prefix?: string
  width?: number
}

export interface LogoIconName {
  name: string
  pages: string[]
  usedClasses?: string[]
}

export interface ManifestFile {
  file?: string
  hash?: string
  href?: string
  icons?: number
  priority?: boolean
}

export interface IconcatManifest {
  allowlist?: {
    files?: Record<string, ManifestFile[]>
    icons?: Record<string, string[]>
  }
  file?: string
  files?: Record<string, ManifestFile>
  global?: ManifestFile[]
  hash?: string
  href?: string
  icons?: number
  mode?: 'catalog' | 'global' | 'page'
  pageRoutes?: Record<string, string>
  pages?: Record<string, ManifestFile[]>
}

export type MainView = 'css' | 'icons'
