import {
  getIconNames,
  iconNameMapToCatalogIcons,
  mergeCatalogIcons,
  normalizeIconClassNames,
  parseDynamicIconValue,
  parseIconName,
} from '@iconcat/core'

import type {
  IconcatCatalogIcons,
  IconcatDiagnostic,
  IconcatIconClassNames,
  IconcatIconName,
} from '@iconcat/core'

import type { IconcatExtractorIconSet, IconcatExtractorOptions } from './config'

export interface ExtractSourceIconsResult {
  allowlistIcons: IconcatCatalogIcons
  classNames: IconcatIconClassNames
  icons: IconcatCatalogIcons
  diagnostics: IconcatDiagnostic[]
}

export function extractSourceIcons(
  code: string,
  options: IconcatExtractorOptions = {},
  file?: string,
): ExtractSourceIconsResult {
  const classIcons = extractClassIcons(code, options)
  const stringLiteralIcons = options.stringLiterals === false
    ? {}
    : extractStringLiteralIcons(code)
  const allowlistIcons = options.iconcatDefinitions === false
    ? {}
    : extractDefinedIconcatIcons(code)
  const diagnostics: IconcatDiagnostic[] = []
  const invalidIcons: string[] = []

  const icons = filterValidIcons(
    mergeCatalogIcons(classIcons.icons, stringLiteralIcons, allowlistIcons),
    options,
    invalidIcons,
  )

  invalidIcons.forEach((icon) => {
    diagnostics.push({
      severity: 'warning',
      message: `Unknown icon "${icon}" was ignored.`,
      file,
    })
  })

  return {
    allowlistIcons: intersectCatalogIcons(allowlistIcons, icons),
    classNames: filterClassNames(classIcons.classNames, icons),
    icons,
    diagnostics,
  }
}

interface ExtractClassIconsResult {
  icons: IconcatCatalogIcons
  classNames: IconcatIconClassNames
}

function extractClassIcons(
  code: string,
  options: IconcatExtractorOptions,
): ExtractClassIconsResult {
  const prefixes = options.classPrefixes || ['icon']
  const found: string[] = []
  const classNames: Record<string, string[]> = Object.create(null)

  for (const token of extractTailwindCandidates(code)) {
    const parsed = parseClassIconToken(token, prefixes)
    if (parsed) {
      found.push(`${parsed.prefix}:${parsed.name}`)
      const key = formatIconKey(parsed)
      ;(classNames[key] || (classNames[key] = [])).push(token)
    }
  }

  return {
    icons: iconNameMapToCatalogIconsFrom(found),
    classNames: normalizeIconClassNames(classNames),
  }
}

function extractTailwindCandidates(code: string) {
  const candidates = new Set<string>()
  const rawTokens = code.split(/[\s"'`<>{}()=]+/)

  for (const token of rawTokens) {
    const candidate = normalizeTailwindCandidateToken(token)
    if (candidate) {
      candidates.add(candidate)
    }
  }

  return [...candidates]
}

function normalizeTailwindCandidateToken(token: string) {
  const candidate = token
    .replace(/^[.,;]+/, '')
    .replace(/[.,;]+$/, '')

  return candidate.includes('-') ? candidate : undefined
}

function parseClassIconToken(
  token: string,
  classPrefixes: string[],
) {
  const value = stripTailwindImportantModifier(stripTailwindVariants(token))

  for (const classPrefix of classPrefixes) {
    const dynamicPrefix = `${classPrefix}-[`
    if (value.startsWith(dynamicPrefix) && value.endsWith(']')) {
      return parseDynamicIconValue(
        value.slice(dynamicPrefix.length, -1),
      )
    }

    const staticPrefix = `${classPrefix}-`
    if (value.startsWith(staticPrefix)) {
      return parseDynamicIconValue(
        value.slice(staticPrefix.length),
      )
    }
  }
}

function stripTailwindImportantModifier(token: string) {
  return token.startsWith('!') ? token.slice(1) : token
}

function stripTailwindVariants(token: string) {
  let depth = 0
  let lastVariantSeparator = -1

  for (let index = 0; index < token.length; index += 1) {
    const char = token[index]
    if (char === '[') {
      depth += 1
    } else if (char === ']') {
      depth = Math.max(0, depth - 1)
    } else if (char === ':' && depth === 0) {
      lastVariantSeparator = index
    }
  }

  return lastVariantSeparator === -1
    ? token
    : token.slice(lastVariantSeparator + 1)
}

function extractStringLiteralIcons(code: string): IconcatCatalogIcons {
  const matches = code.matchAll(/["'`]([^"'`\s]+)["'`]/g)
  const found: string[] = []

  for (const match of matches) {
    const parsed = parseIconName(match[1]) || parseDynamicIconValue(match[1])
    if (parsed && !isKnownNonIconPrefix(parsed.prefix)) {
      found.push(`${parsed.prefix}:${parsed.name}`)
    }
  }

  return iconNameMapToCatalogIconsFrom(found)
}

function extractDefinedIconcatIcons(code: string): IconcatCatalogIcons {
  const matches = code.matchAll(/\bdefineIconcatIcons\s*\(\s*\[([\s\S]*?)\]\s*\)/g)
  const found: string[] = []

  for (const match of matches) {
    const values = match[1].matchAll(/["'`]([^"'`\s]+)["'`]/g)
    for (const value of values) {
      found.push(value[1])
    }
  }

  return iconNameMapToCatalogIconsFrom(found)
}

function isKnownNonIconPrefix(prefix: string) {
  return [
    'data',
    'file',
    'http',
    'https',
    'node',
  ].includes(prefix)
}

function filterValidIcons(
  icons: IconcatCatalogIcons,
  options: IconcatExtractorOptions,
  invalidIcons: string[],
): IconcatCatalogIcons {
  if (!options.iconSets) {
    return icons
  }

  const valid = Object.create(null) as IconcatCatalogIcons

  for (const [prefix, names] of Object.entries(icons)) {
    const iconSet = options.iconSets[prefix]
    if (!iconSet) {
      names.forEach((name) => invalidIcons.push(`${prefix}:${name}`))
      continue
    }

    const validNames = names.filter((name) =>
      iconSetContains(iconSet, name),
    )

    names
      .filter((name) => !validNames.includes(name))
      .forEach((name) => invalidIcons.push(`${prefix}:${name}`))

    if (validNames.length) {
      valid[prefix] = validNames
    }
  }

  return valid
}

function iconSetContains(
  iconSet: IconcatExtractorIconSet,
  name: string,
) {
  if (iconSet === true) {
    return true
  }
  if (Array.isArray(iconSet)) {
    return iconSet.includes(name)
  }
  return !!iconSet.icons?.[name] || !!iconSet.aliases?.[name]
}

function iconNameMapToCatalogIconsFrom(values: string[]) {
  return iconNameMapToCatalogIcons(getIconNames(values))
}

function formatIconKey(icon: IconcatIconName) {
  return `${icon.prefix}:${icon.name}`
}

function filterClassNames(
  classNames: IconcatIconClassNames,
  icons: IconcatCatalogIcons,
) {
  const filtered: IconcatIconClassNames = {}
  for (const [key, values] of Object.entries(classNames)) {
    const parsed = parseIconName(key)
    if (parsed && icons[parsed.prefix]?.includes(parsed.name)) {
      filtered[key] = values
    }
  }
  return normalizeIconClassNames(filtered)
}

function intersectCatalogIcons(
  left: IconcatCatalogIcons,
  right: IconcatCatalogIcons,
) {
  return normalizeCatalogIconIntersection(left, right)
}

function normalizeCatalogIconIntersection(
  left: IconcatCatalogIcons,
  right: IconcatCatalogIcons,
) {
  const result: IconcatCatalogIcons = {}
  for (const [prefix, names] of Object.entries(left)) {
    const validNames = names.filter((name) => right[prefix]?.includes(name))
    if (validNames.length) {
      result[prefix] = validNames
    }
  }
  return result
}
