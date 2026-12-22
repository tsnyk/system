import type { Metadata } from 'next'

import { ArrowUpRightIcon } from '@/components/icons'
import { CREDITS } from '@/legal/credits'

export const metadata: Metadata = { title: 'Credits' }

export default function CreditsPage() {
  return (
    <div className="grid gap-10">
      <header className="grid gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Credits</h1>
        <p className="text-sm text-muted-foreground">
          This system stands on the work of many people. Thank you.
        </p>
      </header>
      {CREDITS.map(({ title, items }) => (
        <section key={title} className="grid gap-3">
          <h2 className="text-base font-semibold">{title}</h2>
          <ul className="stagger grid gap-x-6 sm:grid-cols-2">
            {items.map((item) => (
              <li key={item.name} className="animate-item border-t">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group/credit flex items-baseline justify-between gap-3 rounded-sm py-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span>
                    <span className="font-medium underline-offset-4 group-hover/credit:underline">
                      {item.name}
                    </span>
                    <ArrowUpRightIcon className="ml-1 inline size-3.5 text-muted-foreground transition-transform duration-200 group-hover/credit:translate-x-0.5 group-hover/credit:-translate-y-0.5" />
                    <span className="block text-muted-foreground">{item.use}</span>
                  </span>
                  {item.license && (
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">
                      {item.license}
                    </span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="text-sm text-muted-foreground">
        Names and trademarks belong to their owners. These packages in turn build on many others,
        under their own licenses.
      </p>
    </div>
  )
}
