import { describe, expect, it } from 'vitest'

import { defineIconcatTailwindIcons } from '../src/config'

describe('iconcat Tailwind shared icon config', () => {
  it('derives Tailwind, extractor, and CSS options from one icon config', () => {
    const cus = {
      prefix: 'cus',
      icons: {
        play: {
          body: '<path />',
        },
      },
      aliases: {
        run: {
          parent: 'play',
        },
      },
    }
    const config = defineIconcatTailwindIcons({
      prefix: 'i',
      iconSets: {
        cus,
      },
      static: {
        'bx': '*',
        'svg-spinners': ['180-ring-with-bg'],
      },
      stringLiterals: false,
    })

    expect(config.tailwind).toEqual({
      prefix: 'i',
      iconSets: {
        cus,
      },
      static: {
        'bx': '*',
        'svg-spinners': ['180-ring-with-bg'],
      },
    })
    expect(config.extractor).toEqual({
      classPrefixes: ['i'],
      iconSets: {
        'cus': {
          aliases: {
            run: {
              parent: 'play',
            },
          },
          icons: {
            play: {
              body: '<path />',
            },
          },
        },
        'bx': true,
        'svg-spinners': ['180-ring-with-bg'],
      },
      stringLiterals: false,
    })
    expect(config.css).toEqual({
      prefix: 'i',
      iconSets: {
        cus,
      },
    })
  })

  it('uses the default icon class prefix and supports static icon-set arrays', () => {
    const config = defineIconcatTailwindIcons({
      static: ['mdi-light'],
    })

    expect(config.tailwind.prefix).toBeUndefined()
    expect(config.extractor).toEqual({
      classPrefixes: ['icon'],
      iconSets: {
        'mdi-light': true,
      },
    })
    expect(config.css.prefix).toBeUndefined()
  })
})
