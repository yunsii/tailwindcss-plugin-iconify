declare module '*.css'

declare module 'monaco-editor/esm/external/vscode-css-languageservice/lib/esm/cssLanguageService.js' {
  interface CssFormatEdit {
    newText: string
  }

  interface CssLanguageService {
    format: (
      document: unknown,
      range: undefined,
      options: {
        braceStyle?: 'collapse' | 'expand'
        insertSpaces: boolean
        newlineBetweenRules?: boolean
        newlineBetweenSelectors?: boolean
        preserveNewLines?: boolean
        spaceAroundSelectorSeparator?: boolean
        tabSize: number
      },
    ) => CssFormatEdit[]
  }

  export function getCSSLanguageService(): CssLanguageService
}

declare module 'monaco-editor/esm/external/vscode-css-languageservice/lib/esm/cssLanguageTypes.js' {
  export const TextDocument: {
    create: (uri: string, languageId: string, version: number, content: string) => unknown
  }
}
