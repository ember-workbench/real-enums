// The search of the site. The look of the page needs no script.

// The search controls of the shared header and footer, and the "/" key, open the Scribe palette of
// this site. On ember-workbench.dev the palette of the Workbench takes its place: it searches this
// site and the other tools.
const shared = () => document.querySelector('script[src*="command-palette/boot.js"]')

/** Opens the palette of this site. False when its script did not load. */
function openPalette() {
  const button = document
    .querySelector('[data-scribe-palette]')
    ?.shadowRoot?.querySelector('button')
  if (!button) return false
  // The page is dark in each scheme of the system, so the palette is dark too.
  document
    .querySelector('[data-scribe-palette-dialog]')
    ?.shadowRoot?.querySelector('.scribe-standalone')
    ?.classList.add('dark')
  button.click()
  return true
}

document.addEventListener('click', event => {
  const control = event.target.closest('[data-workbench-search]')
  if (!control || shared() || event.metaKey || event.ctrlKey || event.shiftKey) return
  if (openPalette()) event.preventDefault()
})

// The API reference has these keys for its symbol search, so this listener hears them first. On the
// other pages the Scribe palette hears Ctrl+K itself.
window.addEventListener(
  'keydown',
  event => {
    if (shared() || event.altKey || event.shiftKey) return
    const mod = event.metaKey || event.ctrlKey
    const typing = event.composedPath()[0].matches?.('input, textarea, select, [contenteditable]')
    const slash = event.key === '/' && !mod && !typing
    const modK = event.key === 'k' && mod && document.getElementById('tsd-search')
    if (!(slash || modK) || !openPalette()) return
    event.preventDefault()
    event.stopImmediatePropagation()
  },
  true,
)

// The contents of the guide start closed on a phone, so the page starts with its text. On a wide
// screen they are always open.
const contents = document.querySelector('.guide-sidebar')
if (contents) {
  const phone = matchMedia('(max-width: 860px)')
  const fit = () => (contents.open = !phone.matches)
  fit()
  phone.addEventListener('change', fit)
}
