import type { ReactNode } from 'react'

import { LEGAL_UPDATED } from './pages'

/** A terms or privacy page: title, date and titled sections. */
export function LegalArticle({
  title,
  intro,
  sections,
}: {
  title: string
  intro: ReactNode
  sections: { title: string; body: ReactNode }[]
}) {
  return (
    <article className="grid gap-8 text-sm leading-relaxed">
      <header className="grid gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-muted-foreground">Last updated {LEGAL_UPDATED}</p>
        <p>{intro}</p>
      </header>
      {sections.map((section) => (
        <section key={section.title} className="grid gap-2 [&_ul]:grid [&_ul]:list-disc [&_ul]:gap-1.5 [&_ul]:pl-5">
          <h2 className="text-base font-semibold">{section.title}</h2>
          {section.body}
        </section>
      ))}
    </article>
  )
}
