/**
 * Next Pages Router CSS: global `<link data-n-g>`, server-rendered page
 * `<link data-n-p>`, the `<noscript data-n-css>` anchor, and the page
 * `<style data-n-href>` tags added on client-side navigation.
 */
const NEXT_CSS_SELECTOR = 'link[data-n-g], link[data-n-p], noscript[data-n-css], style[data-n-href]'

/**
 * Move Iconcat stylesheets that sit after Next's first CSS element to just
 * before it, keeping their order. Stylesheets already before it are left in
 * place, so server-rendered pages are not touched.
 */
export function placeIconcatStylesheetsBeforeNextCSS(
  doc: Document,
  hrefs: readonly string[],
) {
  const anchor = doc.head.querySelector(NEXT_CSS_SELECTOR)

  if (!anchor || !anchor.parentNode) {
    return
  }

  for (const href of hrefs) {
    for (const link of Array.from(doc.head.querySelectorAll('link[rel="stylesheet"]'))) {
      if (
        link.getAttribute('href') === href
        && anchor.compareDocumentPosition(link) & 4 // DOCUMENT_POSITION_FOLLOWING
      ) {
        anchor.parentNode.insertBefore(link, anchor)
      }
    }
  }
}
