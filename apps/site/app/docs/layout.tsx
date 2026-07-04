import { DocsLayout } from 'fumadocs-ui/layouts/docs'
import { HomeLayout } from 'fumadocs-ui/layouts/home'

import type { ReactNode } from 'react'

import { source } from '../../source'
import { SiteBrand } from '../site-nav'
import { siteGithubUrl, siteLinks } from '../site-nav-config'

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <HomeLayout
      className='docs-shell'
      links={siteLinks}
      nav={{
        title: <SiteBrand />,
      }}
      githubUrl={siteGithubUrl}
    >
      <DocsLayout
        tree={source.pageTree}
        nav={{
          enabled: false,
        }}
      >
        {children}
      </DocsLayout>
    </HomeLayout>
  )
}
