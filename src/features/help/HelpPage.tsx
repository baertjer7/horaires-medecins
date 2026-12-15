import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { useLang, useT } from '../../i18n'
import { FAQ as FAQ_FR } from './faq.fr'
import type { FaqEntry } from './faq.fr'
import { FAQ as FAQ_NL } from './faq.nl'

/** Minuscules sans accents : « Échange » et « echange » se trouvent. */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

const BULLET = /^- /
const STEP = /^\d+\. /

/** Une réponse : paragraphes séparés par une ligne vide ; « - » pour une liste, « 1. » pour des étapes. */
function Answer({ text }: { text: string }) {
  const blocks = text.trim().split(/\n\n+/)
  return (
    <div className="mt-2 flex flex-col gap-2 text-[15px] leading-snug">
      {blocks.map((block, i): ReactNode => {
        const lines = block.split('\n')
        if (lines.every((l) => BULLET.test(l))) {
          return (
            <ul key={i} className="list-disc pl-5">
              {lines.map((l, j) => (
                <li key={j}>{l.replace(BULLET, '')}</li>
              ))}
            </ul>
          )
        }
        if (lines.every((l) => STEP.test(l))) {
          return (
            <ol key={i} className="list-decimal pl-5">
              {lines.map((l, j) => (
                <li key={j}>{l.replace(STEP, '')}</li>
              ))}
            </ol>
          )
        }
        return <p key={i}>{block}</p>
      })}
    </div>
  )
}

function Section({ id, title, entries }: { id: string; title: string; entries: FaqEntry[] }) {
  if (entries.length === 0) return null
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="px-1 text-[13px] font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
        {title}
      </h2>
      <ul className="flex flex-col gap-2">
        {entries.map((e) => (
          <li key={e.id}>
            <details className="group rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3">
              <summary className="cursor-pointer list-none text-[16px] font-medium marker:hidden">
                <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90">
                  ›
                </span>{' '}
                {e.q}
              </summary>
              <Answer text={e.a} />
            </details>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Aide : questions fréquentes dans la langue choisie, avec recherche ; la section admin est réservée aux admins. */
export default function HelpPage() {
  const t = useT()
  const { lang } = useLang()
  const { isAdmin } = useAuth()
  const [query, setQuery] = useState('')

  const entries = useMemo(() => {
    // Chaque mot saisi doit se trouver dans la question ou la réponse, dans n'importe quel ordre.
    const words = normalize(query).split(/\s+/).filter(Boolean)
    return (lang === 'nl' ? FAQ_NL : FAQ_FR).filter((e) => {
      if (!isAdmin && e.audience !== 'all') return false
      const haystack = normalize(`${e.q} ${e.a}`)
      return words.every((w) => haystack.includes(w))
    })
  }, [lang, isAdmin, query])

  const forAll = entries.filter((e) => e.audience === 'all')
  const forAdmins = entries.filter((e) => e.audience === 'admin')

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 px-4 pb-6">
      <header className="pt-11">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{t('help.title')}</h1>
        <p className="text-[13px] text-[var(--color-text-muted)]">{t('help.intro')}</p>
      </header>
      <input
        type="search"
        aria-label={t('help.search')}
        placeholder={t('help.searchPlaceholder')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="w-full rounded-[var(--radius-md)] bg-[var(--color-surface)] px-4 py-2.5 text-[16px] outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
      />
      {entries.length === 0 ? (
        <p role="status" className="py-8 text-center text-[var(--color-text-muted)]">
          {t('help.empty')}
        </p>
      ) : (
        <>
          <Section id="aide-tous" title={t('help.section.all')} entries={forAll} />
          <Section id="aide-admins" title={t('help.section.admin')} entries={forAdmins} />
        </>
      )}
    </div>
  )
}
