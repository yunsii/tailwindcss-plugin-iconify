import defaultMdxComponents from 'fumadocs-ui/mdx'

import type { ComponentPropsWithoutRef } from 'react'

import { TextCodeBlock } from './components/mdx-code-blocks'
import { getTextContent } from './components/mdx-text'
import { MermaidDiagram } from './components/mermaid-diagram'

type PreProps = ComponentPropsWithoutRef<'pre'> & {
  'icon'?: string
  'data-iconcat-code-kind'?: string
}

export const mdxComponents = {
  ...defaultMdxComponents,
  pre(props: PreProps) {
    const child = props.children

    if (props['data-iconcat-code-kind'] === 'text') {
      return <TextCodeBlock code={getTextContent(child)} />
    }

    if (
      child
      && typeof child === 'object'
      && 'type' in child
      && child.type === 'code'
    ) {
      const chart = getTextContent(child)

      if (/^\s*(?:flowchart|graph|sequenceDiagram|classDiagram|stateDiagram|erDiagram|journey|gantt|pie|mindmap|timeline|gitGraph)\b/.test(chart)) {
        return <MermaidDiagram chart={chart.trim()} />
      }
    }

    return defaultMdxComponents.pre(props)
  },
}
