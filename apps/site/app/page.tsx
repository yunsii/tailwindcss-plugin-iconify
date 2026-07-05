import { Card, Cards } from 'fumadocs-ui/components/card'
import { HomeLayout } from 'fumadocs-ui/layouts/home'

import { HomeNavState } from '../components/home-nav-state'
import {
  Eyebrow,
  PrimaryLink,
  SecondaryLink,
} from '../components/ui'
import { cn } from '../lib/cn'
import { SiteBrand } from './site-nav'
import { siteGithubUrl, siteLinks } from './site-nav-config'

const extractPreview = [
  'iconcat extract',
  '',
  'entries: 5',
  'modules: 42',
  'icons: 18',
  '',
  'write .iconcat/catalog.json',
  'emit iconcat.83f2a4.css',
].join('\n')

const iconLibraries = [
  {
    icons: [
      'icon-[mdi--rocket]',
      'icon-[mdi--sitemap]',
      'icon-[mdi--database]',
      'icon-[mdi--layers]',
      'icon-[mdi--github]',
      'icon-[mdi--cloud]',
    ],
    name: 'Material Design Icons',
    prefix: 'mdi',
  },
  {
    icons: [
      'icon-[line-md--home]',
      'icon-[line-md--search]',
      'icon-[line-md--cloud]',
      'icon-[line-md--github]',
      'icon-[line-md--download]',
      'icon-[line-md--speedometer]',
    ],
    name: 'Line MD',
    prefix: 'line-md',
  },
  {
    icons: [
      'icon-[svg-spinners--3-dots-bounce]',
      'icon-[svg-spinners--bars-scale]',
      'icon-[svg-spinners--pulse-rings-3]',
      'icon-[svg-spinners--wifi]',
      'icon-[svg-spinners--clock]',
      'icon-[svg-spinners--blocks-wave]',
    ],
    name: 'SVG Spinners',
    prefix: 'svg-spinners',
  },
]

export default function HomePage() {
  return (
    <HomeLayout
      className='home-shell'
      githubUrl={siteGithubUrl}
      nav={{
        title: <SiteBrand />,
      }}
      links={siteLinks}
    >
      <HomeNavState />
      <section className='mx-auto grid max-w-[calc(var(--spacing)*295)] grid-cols-[minmax(0,1fr)_minmax(calc(var(--spacing)*85),0.72fr)] items-center gap-13 px-6 pt-26 pb-14 max-tablet:grid-cols-1 max-tablet:gap-7 max-tablet:pt-18'>
        <div className='grid gap-5.5'>
          <Eyebrow>Icon catalog extraction for modern routers</Eyebrow>
          <h1 className='m-0 grid max-w-[calc(var(--spacing)*190)] gap-2 text-[length:calc(var(--spacing)*20.5)] leading-[0.9] font-extrabold tracking-normal text-foreground max-tablet:text-6xl max-mobile:text-[length:calc(var(--spacing)*10.5)] max-mobile:leading-[0.98]'>
            <span className='block text-primary'>Iconcat</span>
            <span className='block text-[color-mix(in_oklab,var(--color-fd-foreground)_88%,var(--iconcat-blue))]'>
              extracts
              <em className='relative isolate ml-[0.22em] inline-block rounded-lg text-[var(--iconcat-ink)] not-italic after:absolute after:inset-x-0 after:bottom-[0.06em] after:-z-10 after:h-[0.34em] after:rounded-md after:bg-iconcat-gold/35'>
                icon CSS
              </em>
            </span>
            <span className='block text-[color-mix(in_oklab,var(--color-fd-foreground)_74%,var(--color-fd-muted-foreground))]'>from reachable routes.</span>
          </h1>
          <p className='m-0 max-w-[calc(var(--spacing)*172.5)] text-lg leading-[1.72] text-muted-foreground'>
            Entry-driven dependency graph extraction for Tailwind icon catalogs,
            page-mode CSS, and framework adapters that stay observable in
            production builds.
          </p>
          <div className='flex flex-wrap gap-3'>
            <PrimaryLink href='/docs'>
              Read the docs
            </PrimaryLink>
            <SecondaryLink href='/docs/concepts/framework-loading'>
              Framework loading
            </SecondaryLink>
          </div>
        </div>
        <div className='min-w-0 overflow-hidden rounded-lg border border-[color-mix(in_oklab,var(--color-fd-primary)_28%,var(--color-fd-border))] bg-[linear-gradient(180deg,color-mix(in_oklab,var(--color-fd-card)_92%,transparent),color-mix(in_oklab,var(--color-fd-accent)_52%,transparent)),var(--color-fd-card)] shadow-[0_calc(var(--spacing)*6)_calc(var(--spacing)*20)_color-mix(in_oklab,var(--color-fd-primary)_14%,transparent)]' aria-label='Iconcat extraction flow'>
          <div className='flex h-9.5 items-center gap-2 border-b border-iconcat-line px-3.5'>
            <span className='size-2.5 rounded-full bg-iconcat-gold' />
            <span className='size-2.5 rounded-full bg-primary' />
            <span className='size-2.5 rounded-full bg-iconcat-blue' />
          </div>
          <pre className='m-0 overflow-auto rounded-none bg-[#09231f] p-5.5 font-mono text-[length:calc(var(--spacing)*3.25)] leading-[1.8] text-[#ddfff7]'>{extractPreview}</pre>
          <div className='grid grid-cols-3 gap-2.5 p-3.5 max-mobile:grid-cols-1'>
            {['priority CSS', 'page CSS', 'manifest'].map((label) => (
              <span className='rounded-lg border border-iconcat-line bg-card/75 px-2 py-2.5 text-center text-xs font-bold text-muted-foreground' key={label}>{label}</span>
            ))}
          </div>
        </div>
      </section>

      <section className='mx-auto grid w-full max-w-[calc(var(--spacing)*295)] gap-5 px-6 pb-10' aria-labelledby='icon-library-heading'>
        <div>
          <Eyebrow>Iconify libraries</Eyebrow>
          <h2 className='mt-4 mb-3 text-4xl leading-[1.08] text-foreground' id='icon-library-heading'>Render many icon sets as CSS.</h2>
          <p className='m-0 max-w-[calc(var(--spacing)*190)] leading-relaxed text-muted-foreground'>
            Iconcat keeps the library prefix in the class name, extracts only the
            icons reachable from source, and emits the final CSS artifact for the
            framework adapter.
          </p>
        </div>
        <div className='grid grid-cols-3 gap-4 max-mobile:grid-cols-1'>
          {iconLibraries.map((library) => (
            <section className='grid gap-4.5 rounded-lg border border-iconcat-line bg-card/85 p-4.5' key={library.prefix}>
              <div className='flex items-center justify-between gap-2.5 font-extrabold text-foreground'>
                <span>{library.name}</span>
                <code className='rounded-md border border-iconcat-line bg-accent/70 px-1.5 py-1 text-xs text-primary'>{library.prefix}</code>
              </div>
              <div className='grid grid-cols-3 gap-2.5' aria-hidden='true'>
                {library.icons.map((icon) => (
                  <span className='grid aspect-square place-items-center rounded-lg border border-[color-mix(in_oklab,var(--color-fd-primary)_24%,var(--color-fd-border))] bg-[linear-gradient(135deg,color-mix(in_oklab,var(--color-fd-primary)_10%,transparent),transparent_68%),color-mix(in_oklab,var(--color-fd-background)_56%,var(--color-fd-card))] text-[length:calc(var(--spacing)*8.5)] text-primary' key={icon}>
                    <span className={icon} />
                  </span>
                ))}
              </div>
            </section>
          ))}
        </div>
      </section>

      <section className='mx-auto grid w-full max-w-[calc(var(--spacing)*295)] gap-4 px-6 pb-24' aria-label='Iconcat documentation links'>
        <Cards className={cn('grid-cols-3', 'max-tablet:grid-cols-1')}>
          <Card
            title='Dependency-tree catalog'
            description='Follows reachable source from framework entries.'
          />
          <Card
            title='Hashed CSS artifacts'
            description='Stable files for production injection and cache reuse.'
          />
          <Card
            title='Framework adapters'
            description='Next App Router, Pages Router, and React Router/Vite.'
          />
        </Cards>
        <Cards className={cn('grid-cols-3', 'max-tablet:grid-cols-1')}>
          <Card
            href='/docs/frameworks/next-app-router'
            title='Next.js App Router'
            description='Automatic route entry discovery with layout-aware page CSS.'
          />
          <Card
            href='/docs/frameworks/next-pages-router'
            title='Next.js Pages Router'
            description='Document head injection, SSG, and SSR page-mode examples.'
          />
          <Card
            href='/docs/frameworks/react-router-vite'
            title='React Router on Vite'
            description='Build-time extraction and runtime page stylesheet loading.'
          />
        </Cards>
      </section>
    </HomeLayout>
  )
}
