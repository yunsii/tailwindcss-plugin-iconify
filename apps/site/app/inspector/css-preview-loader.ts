let cssEditorModulePromise: ReturnType<typeof loadCssEditor> | undefined

export function loadCssEditor() {
  return import('@monaco-editor/react')
}

export function preloadCssPreview() {
  cssEditorModulePromise ||= loadCssEditor()
  return cssEditorModulePromise
}
