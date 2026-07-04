import { HomeLayout } from 'fumadocs-ui/layouts/home'

import { SiteBrand } from '../site-nav'
import { siteGithubUrl, siteLinks } from '../site-nav-config'
import { ProjectInspector } from './project-inspector'

export const metadata = {
  title: 'Project Inspector - Iconcat',
  description: 'Preview generated Iconcat artifacts from a local project folder.',
}

export default function InspectorPage() {
  return (
    <HomeLayout
      className='inspector-page'
      githubUrl={siteGithubUrl}
      nav={{
        title: <SiteBrand />,
      }}
      links={siteLinks}
    >
      <ProjectInspector />
    </HomeLayout>
  )
}
