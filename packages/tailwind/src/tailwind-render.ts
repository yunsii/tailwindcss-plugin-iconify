import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import process from 'node:process'

import consola from 'consola'

import type { IconcatTailwindRenderTarget } from './options'

const packageRequire = createRequire(import.meta.url)
const logger = consola.withTag('iconcat')

interface CSSNode {
  type: string
  nodes?: CSSNode[]
  raws: { semicolon?: boolean }
  selector?: string
  clone: () => CSSNode
  remove: () => void
  toString: () => string
  walkRules?: (callback: (rule: CSSNode) => void) => void
  walkAtRules?: (callback: (atRule: CSSNode) => void) => void
}

type PostCSS = (plugins: unknown[]) => {
  process: (
    css: string,
    options: { from: undefined },
  ) => Promise<{ root: CSSNode }>
}

interface TailwindProject {
  escapeClassName: (className: string) => string
  postcss: PostCSS
  tailwindcss: (config: object) => unknown
}

/**
 * Icon CSS rendered by the project's Tailwind v3 config.
 */
export interface TailwindIconCSSRenderer {
  /** Candidates that produced at least one rule. */
  rendered: ReadonlySet<string>
  /** Render the rules owned by `candidates`, in Tailwind output order. */
  render: (candidates: ReadonlySet<string>) => string
}

interface CompiledNode {
  node: CSSNode
  owners: string[]
}

/**
 * Compile icon candidates through the project's Tailwind v3 config once, so
 * selectors, variants and `important` match the project's main CSS. Each CSS
 * layer then takes the rules whose selector contains one of its candidates.
 *
 * `nextBatch` is called until it returns an empty list, with the candidates
 * rendered so far; use it to add fallback candidates for icons that produced
 * no CSS. Returns `undefined` when a Tailwind v3 install cannot be resolved.
 */
export async function createTailwindIconCSSRenderer(
  target: IconcatTailwindRenderTarget,
  nextBatch: (rendered: ReadonlySet<string>) => string[],
): Promise<TailwindIconCSSRenderer | undefined> {
  const project = loadTailwindProject(target)

  if (!project) {
    return undefined
  }

  const compiled: CompiledNode[] = []
  const rendered = new Set<string>()
  /** Escaped class name -> candidate. */
  const owners = new Map<string, string>()

  for (
    let candidates = nextBatch(rendered);
    candidates.length;
    candidates = nextBatch(rendered)
  ) {
    for (const candidate of candidates) {
      owners.set(project.escapeClassName(candidate), candidate)
    }

    const root = await compileTailwindCandidates(project, target, candidates)

    // Tailwind leaves the last declaration of a rule without `;`, so a parser
    // reading the artifact keeps the whitespace before `}` in a trailing
    // custom property value (`--svg: url(...)\n`).
    root.walkRules?.((rule) => {
      rule.raws.semicolon = true
    })

    for (const node of root.nodes || []) {
      const nodeOwners = getNodeOwners(node, owners)
      nodeOwners.forEach((owner) => rendered.add(owner))
      compiled.push({ node, owners: nodeOwners })
    }
  }

  return {
    rendered,
    render(candidates) {
      return compiled
        .map((item) => renderCompiledNode(item, candidates, owners))
        .filter(Boolean)
        .join('\n')
    },
  }
}

function renderCompiledNode(
  item: CompiledNode,
  candidates: ReadonlySet<string>,
  owners: Map<string, string>,
): string {
  // Rules without a known candidate are kept with any non-empty layer.
  if (item.owners.length && !item.owners.some((owner) => candidates.has(owner))) {
    return ''
  }

  if (item.node.type === 'rule' || !item.owners.length) {
    return item.node.toString()
  }

  const node = item.node.clone()
  node.walkRules?.((rule) => {
    const ruleOwners = getSelectorOwners(rule.selector || '', owners)
    if (ruleOwners.length && !ruleOwners.some((owner) => candidates.has(owner))) {
      rule.remove()
    }
  })
  removeEmptyAtRules(node)

  return node.nodes?.length ? node.toString() : ''
}

function getNodeOwners(
  node: CSSNode,
  owners: Map<string, string>,
) {
  if (node.type === 'rule') {
    return getSelectorOwners(node.selector || '', owners)
  }

  const result = new Set<string>()
  node.walkRules?.((rule) => {
    getSelectorOwners(rule.selector || '', owners).forEach((owner) => result.add(owner))
  })

  return [...result]
}

// A `.class` token in a selector, including CSS escapes such as `\:` or `\31 `.

const CLASS_TOKEN = /\.((?:\\[0-9a-f]{1,6}\s?|\\[^0-9a-f]|[\w-]|[^\0-\x7F])+)/gi

function getSelectorOwners(
  selector: string,
  owners: Map<string, string>,
) {
  const result = new Set<string>()

  for (const match of selector.matchAll(CLASS_TOKEN)) {
    const owner = owners.get(match[1]!)
    if (owner) {
      result.add(owner)
    }
  }

  return [...result]
}

function removeEmptyAtRules(node: CSSNode) {
  let removed = true

  while (removed) {
    removed = false
    node.walkAtRules?.((atRule) => {
      if (atRule.nodes && atRule.nodes.length === 0) {
        atRule.remove()
        removed = true
      }
    })
  }
}

async function compileTailwindCandidates(
  project: TailwindProject,
  target: IconcatTailwindRenderTarget,
  candidates: string[],
) {
  try {
    const result = await project.postcss([
      project.tailwindcss({
        ...target.config,
        content: [{ raw: candidates.join('\n'), extension: 'html' }],
        safelist: [],
      }),
    ]).process('@tailwind components;', { from: undefined })

    return result.root
  } catch (error) {
    throw new Error(
      `[iconcat] Failed to render icon CSS with the Tailwind config: ${
        error instanceof Error ? error.message : String(error)
      }`,
      { cause: error },
    )
  }
}

function loadTailwindProject(
  target: IconcatTailwindRenderTarget,
): TailwindProject | undefined {
  const projectRequire = createRequire(
    resolve(target.cwd || process.cwd(), 'package.json'),
  )

  for (const localRequire of [projectRequire, packageRequire]) {
    let version: string | undefined

    try {
      version = (localRequire('tailwindcss/package.json') as { version?: string }).version
    } catch {
      continue
    }

    if (!version?.startsWith('3.')) {
      logger.warn(
        `Tailwind ${version || 'unknown'} cannot render icon CSS from the Tailwind config; `
        + 'falling back to static and arbitrary icon selectors.',
      )
      return undefined
    }

    try {
      const tailwindRequire = createRequire(localRequire.resolve('tailwindcss/package.json'))
      const escapeModule = tailwindRequire('./lib/util/escapeClassName') as
        | ((className: string) => string)
        | { default: (className: string) => string }

      return {
        escapeClassName: typeof escapeModule === 'function'
          ? escapeModule
          : escapeModule.default,
        postcss: tailwindRequire('postcss') as PostCSS,
        tailwindcss: tailwindRequire('./lib/index.js') as TailwindProject['tailwindcss'],
      }
    } catch (error) {
      logger.warn(
        `Could not load tailwindcss/postcss to render icon CSS (${
          error instanceof Error ? error.message : String(error)
        }); falling back to static and arbitrary icon selectors.`,
      )
      return undefined
    }
  }

  logger.warn(
    'Could not resolve tailwindcss to render icon CSS from the Tailwind config; '
    + 'falling back to static and arbitrary icon selectors.',
  )
  return undefined
}
