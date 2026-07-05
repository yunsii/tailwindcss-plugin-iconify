'use client'

import { getCSSLanguageService } from 'monaco-editor/esm/external/vscode-css-languageservice/lib/esm/cssLanguageService.js'
import { TextDocument } from 'monaco-editor/esm/external/vscode-css-languageservice/lib/esm/cssLanguageTypes.js'
import dynamic from 'next/dynamic'
import { memo, useSyncExternalStore } from 'react'

import { SegmentControlButton, SegmentGroup } from '../../components/ui'
import { cn } from '../../lib/cn'
import { loadCssEditor } from './css-preview-loader'
import { formatBytes } from './format'

import type {
  CssArtifact,
  IconCssRule,
  InspectorDiagnostic,
  InspectorIcon,
  MainView,
  PageUsage,
} from './types'
import type { UnknownIconWarning } from './warnings'

const CssEditor = dynamic(() => {
  return loadCssEditor()
}, {
  loading: () => <div className='css-editor-fallback'>Loading CSS editor...</div>,
  ssr: false,
})

const panelClass = 'grid min-w-0 gap-1'
const panelHeadingClass = 'm-0 mb-0.5 text-sm font-extrabold tracking-normal text-muted-foreground'
const mutedCopyClass = 'text-muted-foreground'

export const MemoIconGrid = memo(IconGrid)

export function SummaryMetric({ label, value }: { label: string, value: string }) {
  return (
    <div className='grid min-w-0 gap-1 border-r border-iconcat-line px-3.5 first:pl-0 last:border-r-0 last:pr-0 max-mobile:min-w-33 max-mobile:basis-33 max-mobile:shrink-0 max-mobile:snap-start max-mobile:rounded-lg max-mobile:border max-mobile:bg-card/75 max-mobile:px-2.5 max-mobile:py-2'>
      <span className='text-muted-foreground max-mobile:text-xs'>{label}</span>
      <strong className='overflow-hidden text-ellipsis whitespace-nowrap text-lg max-mobile:text-base'>{value}</strong>
    </div>
  )
}

export function SegmentButton({
  active,
  label,
  onClick,
}: {
  active: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        'w-full overflow-hidden rounded-md border-0 bg-transparent px-2.5 py-1.5 text-left text-sm font-medium text-ellipsis whitespace-nowrap text-muted-foreground',
        'cursor-pointer hover:text-primary aria-pressed:bg-primary/10 aria-pressed:text-primary',
        'max-mobile:min-h-9 max-mobile:w-auto max-mobile:flex-none max-mobile:rounded-full max-mobile:bg-card/65 max-mobile:px-3 max-mobile:py-2',
      )}
      onClick={onClick}
      type='button'
    >
      {label}
    </button>
  )
}

export function MainViewSwitch({
  activeView,
  disabled,
  onChange,
}: {
  activeView: MainView
  disabled: boolean
  onChange: (view: MainView) => void
}) {
  return (
    <SegmentGroup label='Icon list view'>
      <SegmentControlButton
        aria-pressed={activeView === 'icons'}
        onClick={() => onChange('icons')}
      >
        Icons
      </SegmentControlButton>
      <SegmentControlButton
        aria-pressed={activeView === 'css'}
        disabled={disabled}
        onClick={() => onChange('css')}
      >
        CSS file
      </SegmentControlButton>
    </SegmentGroup>
  )
}

export function Diagnostics({
  diagnostics,
  generateCommand,
}: {
  diagnostics: InspectorDiagnostic[]
  generateCommand: string
}) {
  if (!diagnostics.length) {
    return null
  }

  return (
    <div className='grid min-w-0 gap-2'>
      {diagnostics.map((diagnostic) => (
        <div
          className={cn(
            'flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-card/85 px-3.5 py-3 text-sm',
            diagnostic.severity === 'warning' && 'border-iconcat-gold/50',
            diagnostic.severity === 'error' && 'border-red-600/45',
            diagnostic.severity === 'info' && 'border-iconcat-blue/40',
          )}
          key={diagnostic.message}
        >
          <span className='min-w-0 wrap-anywhere'>{diagnostic.message}</span>
          {diagnostic.message.includes('.iconcat')
            ? <code className='min-w-0 wrap-anywhere rounded-md bg-muted/70 px-1.5 py-1'>{generateCommand}</code>
            : null}
        </div>
      ))}
    </div>
  )
}

function IconCardComponent({
  icon,
  onSelect,
}: {
  icon: InspectorIcon
  onSelect: (id: string) => void
}) {
  return (
    <button
      className={cn(
        'relative grid min-h-16 min-w-0 cursor-pointer grid-cols-[48px_minmax(0,1fr)] items-center gap-3 overflow-hidden border-0 bg-transparent px-2 py-2 text-left font-inherit text-inherit [contain-intrinsic-size:64px] [content-visibility:auto] hover:bg-primary/7',
        'max-mobile:min-h-14 max-mobile:grid-cols-[calc(var(--spacing)*11)_minmax(0,1fr)] max-mobile:gap-2 max-mobile:px-1 max-mobile:hover:bg-transparent max-mobile:active:bg-primary/10',
      )}
      data-color-mode={icon.colorMode}
      onClick={() => onSelect(icon.id)}
      type='button'
    >
      <div className='grid size-11 place-items-center rounded-lg bg-muted/20 text-primary max-mobile:size-10 max-mobile:bg-transparent' aria-hidden='true'>
        <IconPreviewImage icon={icon} sizeClassName='size-8.5 max-mobile:size-8' />
      </div>
      <div className='grid min-w-0 gap-0.5'>
        <strong className='overflow-hidden text-ellipsis whitespace-nowrap text-sm font-semibold max-mobile:text-[length:calc(var(--spacing)*3.75)]' title={icon.name}>{icon.name}</strong>
        <span className='overflow-hidden text-ellipsis whitespace-nowrap text-sm text-muted-foreground max-mobile:text-xs'>
          {icon.prefix}
          {icon.pages.length ? ` · ${icon.pages[0]}` : ''}
        </span>
      </div>
    </button>
  )
}

const IconCard = memo(IconCardComponent)

function IconGrid({
  icons,
  onSelect,
}: {
  icons: InspectorIcon[]
  onSelect: (id: string) => void
}) {
  if (!icons.length) {
    return (
      <div className='grid min-h-60 place-items-center gap-1 rounded-lg border border-iconcat-line bg-card/85 text-muted-foreground'>
        <strong>No matching icons.</strong>
        <span>Adjust the source, page, or search filters.</span>
      </div>
    )
  }

  const cssSections = [
    {
      description: 'Icons included in the default CSS loaded for the current mode.',
      icons: icons.filter((icon) => !icon.deferred),
      id: 'default',
      title: 'Default CSS',
    },
    {
      description: 'Allowlisted icons emitted as deferred CSS and loaded only when requested.',
      icons: icons.filter((icon) => icon.deferred),
      id: 'allowlist',
      title: 'Allowlist deferred CSS',
    },
  ].filter((group) => group.icons.length)

  return (
    <div className='grid min-h-0 content-start gap-4 overflow-auto pr-1 max-mobile:overflow-visible max-mobile:pr-0'>
      {cssSections.map((section) => (
        <section className='grid min-w-0 gap-2.5 max-mobile:gap-1.5' data-css-section={section.id} key={section.id}>
          <header className='grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 border-b border-iconcat-line pb-2 max-mobile:pb-1.5'>
            <div>
              <h3 className='m-0 text-[length:calc(var(--spacing)*3.75)] font-extrabold tracking-normal'>{section.title}</h3>
              <span className='mt-0.5 block overflow-hidden text-ellipsis whitespace-nowrap text-sm text-muted-foreground max-mobile:hidden'>{section.description}</span>
            </div>
            <strong className='whitespace-nowrap text-sm text-muted-foreground'>
              {section.icons.length}
              {' icons'}
            </strong>
          </header>
          {createColorGroups(section.icons).map((group) => (
            <div className='grid gap-1.5' data-color-mode={group.id} key={`${section.id}:${group.id}`}>
              <div className='flex items-center justify-between gap-2 text-sm text-muted-foreground'>
                <span>{group.title}</span>
                <strong>{group.icons.length}</strong>
              </div>
              <div className='grid min-h-0 grid-cols-[repeat(auto-fill,minmax(calc(var(--spacing)*51.25),1fr))] items-start gap-x-3 gap-y-0.5 max-mobile:grid-cols-1 max-mobile:gap-0'>
                {group.icons.map((icon) => (
                  <IconCard
                    icon={icon}
                    key={icon.id}
                    onSelect={onSelect}
                  />
                ))}
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}

export function UnknownIconWarnings({
  onSelectWarning,
  selectedWarningIcon,
  warnings,
}: {
  onSelectWarning: (value: string) => void
  selectedWarningIcon?: string
  warnings: UnknownIconWarning[]
}) {
  if (!warnings.length) {
    return (
      <div className='grid min-h-60 place-items-center gap-1 rounded-lg border border-iconcat-line bg-card/85 text-muted-foreground'>
        <strong>No warnings.</strong>
        <span>All generated icon references are previewable.</span>
      </div>
    )
  }

  const total = warnings.reduce((sum, warning) => sum + warning.count, 0)

  return (
    <section className='grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] gap-2.5 overflow-hidden rounded-lg border border-iconcat-gold/55 bg-card/75 px-3.5 py-3'>
      <header className='grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b border-iconcat-line pb-2'>
        <div className='min-w-0'>
          <h3 className='m-0 text-[length:calc(var(--spacing)*3.75)] font-extrabold tracking-normal'>Warnings</h3>
          <p className='m-0 mt-0.5 text-sm text-muted-foreground'>
            Unknown icons were referenced by source code but were not emitted into generated CSS.
          </p>
        </div>
        <strong className='whitespace-nowrap text-sm text-muted-foreground'>
          {warnings.length}
          {' icons · '}
          {total}
          {' refs'}
        </strong>
      </header>
      <div className='grid min-h-0 grid-cols-[repeat(auto-fill,minmax(calc(var(--spacing)*62),1fr))] content-start gap-2 overflow-y-auto overflow-x-hidden pr-1 max-mobile:grid-cols-1 max-mobile:overflow-visible max-mobile:pr-0'>
        {warnings.map((warning) => (
          <button
            aria-pressed={selectedWarningIcon === warning.icon}
            className='grid min-w-0 cursor-pointer gap-1 rounded-md border-0 bg-transparent px-2 py-2 text-left font-inherit text-inherit hover:bg-primary/7 aria-pressed:bg-primary/10'
            key={warning.icon}
            onClick={() => onSelectWarning(warning.icon)}
            type='button'
          >
            <span className='grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2'>
              <code className='overflow-hidden text-ellipsis whitespace-nowrap text-sm text-primary'>{warning.icon}</code>
              <strong className='text-xs text-muted-foreground'>
                {warning.count}
                x
              </strong>
            </span>
            <span className='overflow-hidden text-ellipsis whitespace-nowrap text-xs text-muted-foreground'>
              {[...warning.files][0] || warning.locations[0]}
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

export function WarningDetail({
  copiedValue,
  onClose,
  onCopy,
  warning,
}: {
  copiedValue?: string
  onClose?: () => void
  onCopy: (value: string) => void
  warning?: UnknownIconWarning
}) {
  if (!warning) {
    return (
      <section className={`${panelClass} min-h-65 content-center border-b border-iconcat-line pb-4 text-center last:border-b-0 last:pb-0`}>
        <div className='grid size-18 place-items-center justify-self-center bg-transparent' aria-hidden='true'>
          <span className='size-6.5 rounded-lg border-2 border-iconcat-gold/55' />
        </div>
        <h2 className='m-0 text-xl'>Select a warning</h2>
        <p className='mx-auto max-w-65 text-muted-foreground leading-normal'>Choose a warning from the list to inspect the unresolved icon and source references.</p>
      </section>
    )
  }

  return (
    <section className={`${panelClass} gap-3 border-b border-iconcat-line pb-4 last:border-b-0 last:pb-0 max-mobile:border-b-0 max-mobile:pb-0`}>
      <div className='grid h-31 place-items-center border-b border-iconcat-line bg-transparent text-iconcat-gold max-mobile:h-19' aria-hidden='true'>
        <span className='grid size-18 place-items-center rounded-lg border border-iconcat-gold/55 text-[length:calc(var(--spacing)*8)] font-extrabold max-mobile:size-12 max-mobile:text-xl'>!</span>
      </div>
      <div className='grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-3'>
        <div className='grid min-w-0 gap-0.5'>
          <h2 className='m-0 overflow-hidden text-ellipsis whitespace-nowrap text-[length:calc(var(--spacing)*5.5)] max-mobile:text-[length:calc(var(--spacing)*4.75)]'>{warning.icon}</h2>
          <span className='text-sm font-bold text-muted-foreground'>Unknown icon</span>
        </div>
        {onClose
          ? (
              <button className='hidden min-h-8.5 cursor-pointer items-center justify-center rounded-full border border-iconcat-line bg-card/85 px-3 text-sm font-bold text-primary max-mobile:inline-flex' type='button' onClick={onClose}>
                Close
              </button>
            )
          : null}
      </div>
      <button className='grid min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 border-0 border-b border-iconcat-line bg-transparent py-2 text-left font-inherit hover:text-primary max-mobile:min-h-12' type='button' onClick={() => onCopy(warning.icon)}>
        <span>Copy icon name</span>
        {copiedValue === warning.icon ? <strong className='text-xs text-primary'>Copied</strong> : null}
      </button>
      <DetailList label='References' values={[String(warning.count)]} />
      <WarningLocationList values={warning.locations} />
    </section>
  )
}

function createColorGroups(icons: InspectorIcon[]) {
  return [
    {
      icons: icons.filter((icon) => icon.colorMode === 'recolorable'),
      id: 'recolorable',
      title: 'Colorable',
    },
    {
      icons: icons.filter((icon) => icon.colorMode === 'fixed'),
      id: 'fixed',
      title: 'Fixed colors',
    },
    {
      icons: icons.filter((icon) => icon.colorMode === 'unknown'),
      id: 'unknown',
      title: 'Unknown color mode',
    },
  ].filter((group) => group.icons.length)
}

export function IconDetail({
  copiedValue,
  cssRules,
  icon,
  onCopy,
  onClose,
  onOpenCssFile,
}: {
  copiedValue?: string
  cssRules: IconCssRule[]
  icon?: InspectorIcon
  onCopy: (value: string) => void
  onClose?: () => void
  onOpenCssFile: (artifact: CssArtifact) => void
}) {
  if (!icon) {
    return (
      <section className={`${panelClass} min-h-65 content-center border-b border-iconcat-line pb-4 text-center last:border-b-0 last:pb-0`}>
        <div className='grid size-18 place-items-center justify-self-center bg-transparent' aria-hidden='true'>
          <span className='size-6.5 rounded-lg border-2 border-primary/35' />
        </div>
        <h2 className='m-0 text-xl'>Select an icon</h2>
        <p className='mx-auto max-w-65 text-muted-foreground leading-normal'>Choose an icon from the list to inspect copy values, pages, entries, and source metadata.</p>
      </section>
    )
  }

  return (
    <section className={`${panelClass} gap-3 border-b border-iconcat-line pb-4 last:border-b-0 last:pb-0 max-mobile:border-b-0 max-mobile:pb-0`}>
      <div className='grid h-31 place-items-center border-b border-iconcat-line bg-transparent text-primary max-mobile:h-19' aria-hidden='true'>
        <IconPreviewImage icon={icon} sizeClassName='size-18 max-mobile:size-12' />
      </div>
      <div className='grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-3'>
        <div className='grid min-w-0 gap-0.5'>
          <h2 className='m-0 overflow-hidden text-ellipsis whitespace-nowrap text-[length:calc(var(--spacing)*5.5)] max-mobile:text-[length:calc(var(--spacing)*4.75)]'>{icon.name}</h2>
          <span className='text-sm font-bold text-muted-foreground'>{icon.prefix}</span>
        </div>
        {onClose
          ? (
              <button className='hidden min-h-8.5 cursor-pointer items-center justify-center rounded-full border border-iconcat-line bg-card/85 px-3 text-sm font-bold text-primary max-mobile:inline-flex' type='button' onClick={onClose}>
                Close
              </button>
            )
          : null}
      </div>
      <div className='flex min-w-0 flex-wrap gap-1.5'>
        <span className='text-sm font-bold leading-none text-muted-foreground'>{icon.colorMode === 'fixed' ? 'Fixed colors' : 'Supports color'}</span>
        {icon.deferred ? <span className='text-sm font-bold leading-none text-muted-foreground'>Deferred allowlist CSS</span> : null}
      </div>
      <div className='grid gap-2'>
        {icon.copies.map((copy) => (
          <button className='grid min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-0 border-b border-iconcat-line bg-transparent py-2 text-left font-inherit hover:text-primary max-mobile:min-h-12' key={copy} type='button' onClick={() => onCopy(copy)}>
            <span>{copy.includes('-[') ? 'Tailwind bracket' : 'Static class'}</span>
            <code className='col-span-full overflow-hidden text-ellipsis whitespace-nowrap text-sm text-primary'>{copy}</code>
            {copiedValue === copy ? <strong className='text-xs text-primary'>Copied</strong> : null}
          </button>
        ))}
      </div>
      <DetailList label='Used classes' values={icon.usedClasses} />
      <DetailList label='Pages' values={icon.pages} />
      <DetailList label='Entries' values={icon.entries} />
      <IconCssRules
        copiedValue={copiedValue}
        rules={cssRules}
        onCopy={onCopy}
        onOpenCssFile={onOpenCssFile}
      />
      <p className='overflow-hidden text-ellipsis whitespace-nowrap text-sm text-muted-foreground'>{icon.source}</p>
    </section>
  )
}

function IconCssRules({
  copiedValue,
  onCopy,
  onOpenCssFile,
  rules,
}: {
  copiedValue?: string
  onCopy: (value: string) => void
  onOpenCssFile: (artifact: CssArtifact) => void
  rules: IconCssRule[]
}) {
  return (
    <div className='grid min-h-0 min-w-0 gap-2 border-t border-iconcat-line pt-3'>
      <div className='flex items-center justify-between gap-2.5'>
        <span className='text-sm font-bold text-muted-foreground'>Selected icon CSS</span>
        {rules.length
          ? (
              <button className='cursor-pointer border-0 bg-transparent p-0 text-sm text-primary' type='button' onClick={() => onCopy(rules.map((rule) => rule.css).join('\n\n'))}>
                {copiedValue === rules.map((rule) => rule.css).join('\n\n') ? 'Copied' : 'Copy rules'}
              </button>
            )
          : null}
      </div>
      {rules.length
        ? rules.map((rule) => (
            <div className='grid min-w-0 gap-1.5' key={`${rule.artifact.file}:${rule.css}`}>
              <button className='overflow-hidden text-ellipsis whitespace-nowrap border-0 bg-transparent p-0 text-left text-sm text-primary hover:underline hover:underline-offset-3' type='button' onClick={() => onOpenCssFile(rule.artifact)}>
                {rule.artifact.file}
              </button>
              <pre className='m-0 max-h-55 overflow-auto border-t border-iconcat-line pt-2 text-xs leading-relaxed whitespace-pre-wrap max-mobile:max-h-35'>{rule.css}</pre>
            </div>
          ))
        : <p className={mutedCopyClass}>No matching CSS rule was found in generated artifacts for this icon.</p>}
    </div>
  )
}

function DetailList({ label, values }: { label: string, values: string[] }) {
  if (!values.length) {
    return null
  }

  return (
    <div className='grid gap-2'>
      <span className='text-sm font-bold text-muted-foreground'>{label}</span>
      <div className='flex min-w-0 flex-wrap gap-1.5'>
        {values.map((value) => <code className='min-w-0 max-w-full overflow-hidden text-ellipsis whitespace-nowrap text-sm text-primary' key={value}>{value}</code>)}
      </div>
    </div>
  )
}

function WarningLocationList({ values }: { values: string[] }) {
  if (!values.length) {
    return null
  }

  return (
    <div className='grid min-w-0 gap-2'>
      <span className='text-sm font-bold text-muted-foreground'>Source locations</span>
      <div className='grid min-w-0 gap-1.5'>
        {values.map((value) => (
          <code className='min-w-0 rounded-md bg-muted/35 px-2 py-1.5 text-xs leading-relaxed wrap-anywhere text-primary' key={value}>
            {value}
          </code>
        ))}
      </div>
    </div>
  )
}

export function ArtifactExplorer({
  activePage,
  artifacts,
  copiedValue,
  onCopy,
  onSelect,
  selectedArtifact,
}: {
  activePage?: PageUsage
  artifacts: CssArtifact[]
  copiedValue?: string
  onCopy: (value: string) => void
  onSelect: (file: string) => void
  selectedArtifact?: CssArtifact
}) {
  return (
    <section className={`${panelClass} grid-rows-[auto_auto_minmax(0,1fr)] gap-3 overflow-hidden max-mobile:gap-2.5 max-mobile:overflow-visible`}>
      <div>
        <h2 className={panelHeadingClass}>{activePage ? `Route ${activePage.route}` : 'CSS artifacts'}</h2>
        {activePage
          ? <p className={mutedCopyClass}>{activePage.entry}</p>
          : null}
      </div>

      {artifacts.length
        ? (
            <>
              <div className='grid max-h-33 min-w-0 grid-cols-[repeat(auto-fit,minmax(calc(var(--spacing)*52.5),1fr))] gap-2 overflow-auto max-mobile:flex max-mobile:max-h-none max-mobile:overflow-x-auto max-mobile:pb-0.5'>
                {artifacts.map((artifact) => (
                  <ArtifactItem
                    artifact={artifact}
                    key={`${artifact.label}:${artifact.file}`}
                    onSelect={onSelect}
                    selected={selectedArtifact?.file === artifact.file}
                  />
                ))}
              </div>
              <CssPreview
                artifact={selectedArtifact}
                copiedValue={copiedValue}
                key={selectedArtifact?.file}
                onCopy={onCopy}
              />
            </>
          )
        : <p className={mutedCopyClass}>No CSS artifacts found.</p>}
    </section>
  )
}

function ArtifactItem({
  artifact,
  onSelect,
  selected,
}: {
  artifact: CssArtifact
  onSelect: (file: string) => void
  selected: boolean
}) {
  return (
    <button
      aria-pressed={selected}
      className='grid min-w-0 cursor-pointer gap-1 rounded-lg border border-iconcat-line bg-card/60 p-2.5 text-left font-inherit text-foreground hover:border-primary/40 hover:bg-primary/10 hover:text-primary aria-pressed:border-primary/40 aria-pressed:bg-primary/10 aria-pressed:text-primary max-mobile:flex-[0_0_min(82vw,310px)]'
      type='button'
      onClick={() => onSelect(artifact.file)}
    >
      <span className='font-bold'>{artifact.label}</span>
      <code className='overflow-hidden text-ellipsis whitespace-nowrap text-sm text-primary'>{artifact.file}</code>
      <small className='text-muted-foreground'>
        {artifact.icons ?? 0}
        {' icons'}
        {artifact.bytes !== undefined ? ` · ${formatBytes(artifact.bytes)}` : ''}
        {artifact.gzipBytes !== undefined ? ` · gzip ${formatBytes(artifact.gzipBytes)}` : ''}
        {artifact.priority ? ' · priority' : ''}
        {artifact.deferred ? ' · deferred' : ''}
        {artifact.hash ? ` · ${artifact.hash}` : ''}
        {artifact.text ? '' : ' · missing file'}
      </small>
    </button>
  )
}

function CssPreview({
  artifact,
  copiedValue,
  onCopy,
}: {
  artifact?: CssArtifact
  copiedValue?: string
  onCopy: (value: string) => void
}) {
  if (!artifact) {
    return null
  }

  const displayCss = artifact.text ? formatCssWithMonaco(artifact.text, artifact.file) : ''

  return (
    <div className='grid min-h-0 min-w-0 grid-rows-[auto_auto_minmax(0,1fr)] gap-2 overflow-hidden border-t border-iconcat-line pt-3 max-mobile:min-h-110'>
      <div className='flex items-center justify-between gap-2.5'>
        <span className='text-sm font-bold text-muted-foreground'>CSS preview</span>
        {artifact.text
          ? (
              <button className='cursor-pointer border-0 bg-transparent p-0 text-sm text-primary' type='button' onClick={() => onCopy(displayCss)}>
                {copiedValue === displayCss ? 'Copied' : 'Copy CSS'}
              </button>
            )
          : null}
      </div>
      <div className='grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2'>
        <code className='overflow-hidden text-ellipsis whitespace-nowrap text-sm text-primary'>{artifact.file}</code>
        {artifact.bytes !== undefined
          ? (
              <span className='whitespace-nowrap text-sm text-muted-foreground'>
                {formatBytes(artifact.bytes)}
                {artifact.gzipBytes !== undefined ? ` · gzip ${formatBytes(artifact.gzipBytes)}` : ''}
              </span>
            )
          : null}
      </div>
      {artifact.text
        ? <CssCodeViewer value={displayCss} />
        : <p className={mutedCopyClass}>Manifest references this CSS file, but the file was not found in the selected folder.</p>}
    </div>
  )
}

function CssCodeViewer({
  value,
}: {
  value: string
}) {
  const theme = useMonacoTheme()

  return (
    <div className='css-editor-shell'>
      <CssEditor
        defaultLanguage='css'
        height='100%'
        options={{
          automaticLayout: true,
          fontFamily: 'var(--font-mono)',
          fontSize: 13,
          lineDecorationsWidth: 8,
          lineNumbersMinChars: 4,
          minimap: { enabled: false },
          readOnly: true,
          renderLineHighlight: 'gutter',
          scrollBeyondLastLine: false,
          tabSize: 2,
          wordWrap: 'on',
        }}
        theme={theme}
        value={value}
      />
    </div>
  )
}

function IconPreviewImage({
  icon,
  sizeClassName,
}: {
  icon: InspectorIcon
  sizeClassName: string
}) {
  if (icon.svgImageValue) {
    if (icon.colorMode === 'recolorable') {
      return (
        <span
          className={cn('inline-block bg-current', sizeClassName)}
          style={{
            WebkitMask: `${icon.svgImageValue} center / contain no-repeat`,
            mask: `${icon.svgImageValue} center / contain no-repeat`,
          }}
        />
      )
    }

    return (
      <span
        className={cn('inline-block bg-contain bg-center bg-no-repeat', sizeClassName)}
        style={{ backgroundImage: icon.svgImageValue }}
      />
    )
  }

  const imageUri = icon.svgImageUri || icon.svgDataUri

  if (!imageUri) {
    return <span className='text-sm font-bold text-primary'>{icon.prefix}</span>
  }

  if (icon.colorMode === 'recolorable') {
    return (
      <span
        className={cn('inline-block bg-current', sizeClassName)}
        style={{
          WebkitMask: `url("${imageUri}") center / contain no-repeat`,
          mask: `url("${imageUri}") center / contain no-repeat`,
        }}
      />
    )
  }

  return <img className={sizeClassName} alt='' src={imageUri} />
}

function useMonacoTheme() {
  const isDark = useSyncExternalStore(
    (onStoreChange) => {
      if (typeof document === 'undefined') {
        return () => {}
      }

      const root = document.documentElement
      const observer = new MutationObserver(onStoreChange)

      observer.observe(root, { attributeFilter: ['class'], attributes: true })

      return () => observer.disconnect()
    },
    () => document.documentElement.classList.contains('dark'),
    () => false,
  )

  return isDark ? 'vs-dark' : 'vs'
}

function formatCssWithMonaco(css: string, file: string) {
  const document = TextDocument.create(`file:///${file}`, 'css', 0, css)
  const edits = getCSSLanguageService().format(document, undefined, {
    braceStyle: 'collapse',
    insertSpaces: true,
    newlineBetweenRules: true,
    newlineBetweenSelectors: true,
    preserveNewLines: true,
    spaceAroundSelectorSeparator: false,
    tabSize: 2,
  })

  return edits[0]?.newText || css
}
