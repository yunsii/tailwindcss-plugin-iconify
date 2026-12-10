import { CodeBlock, Pre } from 'fumadocs-ui/components/codeblock'

export function TextCodeBlock({ code }: { code: string }) {
  let offset = 0

  return (
    <CodeBlock
      className='iconcat-text-codeblock'
      viewportProps={{ className: 'iconcat-text-codeblock-viewport' }}
    >
      <Pre className='iconcat-text-codeblock-pre'>
        <code>
          {code.split('\n').map((line) => {
            const key = `${offset}:${line}`
            offset += line.length + 1

            return (
              <span className='line' key={key}>
                <span>{line}</span>
              </span>
            )
          })}
        </code>
      </Pre>
    </CodeBlock>
  )
}
