// TypeDoc plugin for the API reference at ember-workbench.dev/real-enums/api/:
//
// - Each page gets the marketing site's link-preview card and JSON-LD, which TypeDoc has no
//   option for (it writes the canonical link and sitemap itself, from hostedBaseUrl).
// - Each page gets the header, the footer and the search that all Workbench sites share, from the
//   kit in scripts/workbench-footer/.
// - Members a class inherits from the standard library are dropped: `Enum extends String`, so
//   every enum page would otherwise list all of String's methods, whose lib.d.ts comments
//   also hold links TypeDoc can't resolve.
import { readFileSync } from 'node:fs'

import { Converter, JSX, ReflectionKind } from 'typedoc'

import { renderFooter, renderHeader } from './workbench-footer/footer.mjs'

const SITE = 'https://ember-workbench.dev/real-enums/'
const CARD = `${SITE}social-card.png`

const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const config = json('../workbench-footer.json')
const family = json('./workbench-footer/family.json')

/** The path of a page from the site root, and the path from the page back to the site root. */
const place = url => ({ page: `api/${url}`, up: '../'.repeat(url.split('/').length) })
const raw = html => JSX.createElement(JSX.Raw, { html })

const fromStdLib = reflection =>
  reflection.sources?.length > 0 &&
  reflection.sources.every(source => /node_modules\/typescript\/lib\//.test(source.fullFileName))

export function load(app) {
  app.converter.on(Converter.EVENT_RESOLVE_BEGIN, context => {
    for (const reflection of context.project.getReflectionsByKind(ReflectionKind.ClassMember))
      if (reflection.inheritedFrom && fromStdLib(reflection))
        context.project.removeReflection(reflection)
  })

  app.renderer.hooks.on('body.begin', context => {
    const at = place(context.page.url)
    return raw(
      renderHeader(config, family, at) +
        `<div data-scribe-palette data-index="${at.up}search-index.json" data-label="Search the guide" hidden></div>`,
    )
  })

  app.renderer.hooks.on('body.end', context =>
    raw(renderFooter(config, family, place(context.page.url))),
  )

  app.renderer.hooks.on('head.end', context => {
    const { up } = place(context.page.url)
    const base = app.options.getValue('hostedBaseUrl')
    const url = new URL(context.page.url.replace(/(^|\/)index\.html$/, '$1'), base).href
    const title = context.page.model.isProject?.()
      ? 'real-enums API reference'
      : `${context.page.model.name} · real-enums API`
    const description = context.page.model.comment?.summary
      .map(part => part.text)
      .join('')
      .split('\n\n')[0]
    const ld = {
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      headline: title,
      url,
      isPartOf: { '@type': 'WebSite', name: 'real-enums', url: SITE },
      about: {
        '@type': 'SoftwareSourceCode',
        name: 'real-enums',
        codeRepository: 'https://github.com/ember-workbench/real-enums',
        programmingLanguage: 'TypeScript',
      },
      author: { '@type': 'Person', name: 'Joe Gaudet', url: 'https://joegaudet.com/' },
    }
    return JSX.createElement(
      JSX.Fragment,
      null,
      JSX.createElement('meta', { property: 'og:type', content: 'article' }),
      JSX.createElement('meta', { property: 'og:site_name', content: 'real-enums' }),
      JSX.createElement('meta', { property: 'og:title', content: title }),
      description &&
        JSX.createElement('meta', { property: 'og:description', content: description }),
      JSX.createElement('meta', { property: 'og:url', content: url }),
      JSX.createElement('meta', { property: 'og:image', content: CARD }),
      JSX.createElement('meta', { property: 'og:image:width', content: '1200' }),
      JSX.createElement('meta', { property: 'og:image:height', content: '630' }),
      JSX.createElement('meta', { name: 'twitter:card', content: 'summary_large_image' }),
      JSX.createElement('link', {
        rel: 'alternate',
        type: 'text/plain',
        href: `${SITE}llms.txt`,
        title: 'llms.txt',
      }),
      raw(
        // The site is dark. TypeDoc reads this key before it paints the page.
        `<script>localStorage.setItem('tsd-theme', 'dark')</script>` +
          `<link rel="stylesheet" href="${up}workbench-footer.css">` +
          `<link rel="stylesheet" href="${up}vendor/scribe-palette/palette.css">` +
          `<script type="module" src="${up}vendor/scribe-palette/palette.js"></script>` +
          `<script src="${up}site.js" defer></script>`,
      ),
      JSX.createElement(
        'script',
        { type: 'application/ld+json' },
        JSX.createElement(JSX.Raw, { html: JSON.stringify(ld).replaceAll('<', '\\u003c') }),
      ),
    )
  })
}
