/* eslint-disable node/prefer-global/process */
import {
  getIconcatCSSHrefs,
  readIconcatManifestSync,
} from '@iconcat/adapter-utils/manifest'
import {
  getNextAppRouterPageCSSFilesFromManifest,
} from '@iconcat/adapter-utils/next-app-router'
import { createElement } from 'react'

import type { IconcatCSSManifestFile, IconcatPageRoute, ReadIconcatManifestOptions } from '@iconcat/adapter-utils/manifest'

export interface IconcatAppRouterStylesheetsProps extends ReadIconcatManifestOptions {
  precedence?: string
}

export function IconcatAppRouterStylesheets(
  { precedence = 'next', ...options }: IconcatAppRouterStylesheetsProps = {},
) {
  const hrefs = process.env.NODE_ENV === 'production'
    ? getIconcatCSSHrefs(options)
    : []

  if (process.env.NODE_ENV !== 'production' || !hrefs?.length) {
    return null
  }

  return (
    <>
      {hrefs.map((href) => (
        createElement('link', {
          href,
          key: href,
          precedence,
          rel: 'stylesheet',
        })
      ))}
    </>
  )
}

export interface IconcatAllowlistManifestScriptProps extends ReadIconcatManifestOptions {
  globalName?: string
}

export function IconcatAllowlistManifestScript(
  { globalName = '__ICONCAT_ALLOWLIST_MANIFEST__', ...options }: IconcatAllowlistManifestScriptProps = {},
) {
  if (process.env.NODE_ENV !== 'production') {
    return null
  }

  try {
    const manifest = readIconcatManifestSync(options)

    if (!manifest.allowlist) {
      return null
    }

    return createElement('script', {
      dangerouslySetInnerHTML: {
        __html: `window.${globalName}=${JSON.stringify(manifest)}`,
      },
    })
  } catch {
    return null
  }
}

export interface IconcatAppRouterPageStylesheetsProps extends IconcatAppRouterStylesheetsProps {
  page: IconcatPageRoute
}

export function IconcatAppRouterPageStylesheets(
  { page, precedence = 'next', ...options }: IconcatAppRouterPageStylesheetsProps,
) {
  const files = process.env.NODE_ENV === 'production'
    ? readIconcatPageCSSFiles(page, options)
    : []

  if (process.env.NODE_ENV !== 'production' || !files?.length) {
    return null
  }

  return (
    <>
      {files.map((file) => (
        createElement('link', {
          href: file.href,
          key: file.href,
          precedence,
          rel: 'stylesheet',
        })
      ))}
    </>
  )
}

function readIconcatPageCSSFiles(
  page: IconcatPageRoute,
  options: ReadIconcatManifestOptions,
): IconcatCSSManifestFile[] {
  const manifest = readIconcatManifestSync(options)
  return getNextAppRouterPageCSSFilesFromManifest(manifest, page)
}
