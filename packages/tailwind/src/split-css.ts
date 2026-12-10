import postcss from 'postcss'

import type { ChildNode, Container, Root } from 'postcss'

export interface SplitIconCSSOptions {
  /**
   * Custom property that carries the SVG data URI. Same as `varName` in the
   * icon CSS options; `null` means the SVG is inlined into `mask-image` or
   * `background`. Defaults to `svg`.
   */
  varName?: string | null
}

export interface SplitIconCSSResult {
  /** Rules that size and position icons without painting anything. */
  layout: string
  /** Rules that paint icons: backgrounds, masks, colors and the SVG variable. */
  paint: string
  /**
   * Custom properties that are neither the SVG variable nor Tailwind's
   * `--tw-*`. They stay in the layout CSS; callers may warn about them.
   */
  unknownCustomProperties: string[]
}

/** At-rules whose children are style rules; they are split recursively. */
const CONTAINER_AT_RULES = new Set([
  'container',
  'document',
  'layer',
  'media',
  'scope',
  'starting-style',
  'supports',
])

const PAINT_PROPERTY = /^(?:-webkit-)?(?:background|mask)(?:-|$)|^color$/i

/**
 * Split icon CSS by declaration into a layout part and a paint part.
 *
 * Selectors and at-rule structure are kept on both sides; rules and at-rules
 * left without declarations are dropped. A property always lands on the same
 * side, so loading the paint CSS right after the layout CSS keeps the cascade
 * of every property the same as loading the unsplit CSS.
 */
export function splitIconCSS(
  css: string,
  options: SplitIconCSSOptions = {},
): SplitIconCSSResult {
  const varName = options.varName === undefined ? 'svg' : options.varName
  const paintVariable = varName ? `--${varName}` : undefined
  const unknownCustomProperties = new Set<string>()
  const source = postcss.parse(css)
  const layout = postcss.root()
  const paint = postcss.root()

  const isPaint = (prop: string) => {
    if (prop.startsWith('--')) {
      if (prop === paintVariable) {
        return true
      }

      if (!prop.startsWith('--tw-')) {
        unknownCustomProperties.add(prop)
      }

      return false
    }

    return PAINT_PROPERTY.test(prop)
  }

  splitContainer(source, layout, paint, isPaint)

  return {
    layout: stringify(layout),
    paint: stringify(paint),
    unknownCustomProperties: [...unknownCustomProperties].sort(),
  }
}

function splitContainer(
  source: Container,
  layout: Container,
  paint: Container,
  isPaint: (prop: string) => boolean,
) {
  source.each((node: ChildNode) => {
    if (node.type === 'decl') {
      ;(isPaint(node.prop) ? paint : layout).append(node.clone())
      return
    }

    if (
      node.type === 'rule'
      || (node.type === 'atrule' && node.nodes && CONTAINER_AT_RULES.has(node.name.toLowerCase()))
    ) {
      const layoutNode = node.clone({ nodes: [] })
      const paintNode = node.clone({ nodes: [] })

      splitContainer(node, layoutNode, paintNode, isPaint)

      if (layoutNode.nodes?.length) {
        layout.append(layoutNode)
      }
      if (paintNode.nodes?.length) {
        paint.append(paintNode)
      }
      return
    }

    // Comments and non-container at-rules (`@keyframes`, `@font-face`, ...)
    // paint nothing by themselves; keep them whole on the blocking side.
    layout.append(node.clone())
  })
}

function stringify(root: Root) {
  root.walkRules((rule) => {
    rule.raws.semicolon = true
  })
  root.walkAtRules((atRule) => {
    if (atRule.nodes) {
      atRule.raws.semicolon = true
    }
  })

  return root.nodes.length ? root.toString().trim() : ''
}
