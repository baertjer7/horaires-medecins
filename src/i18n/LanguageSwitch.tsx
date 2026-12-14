import { useLang, useT } from './index'
import type { Lang } from './index'

const LANGS: Lang[] = ['fr', 'nl']

/** Sélecteur discret « FR | NL » : changement immédiat, mémorisé dans le navigateur. */
export default function LanguageSwitch({ className = '' }: { className?: string }) {
  const { lang, setLang } = useLang()
  const t = useT()
  return (
    <div role="group" aria-label={t('lang.switch')} className={`flex items-center text-xs ${className}`}>
      {LANGS.map((l, i) => (
        <span key={l} className="flex items-center">
          {i > 0 && (
            <span aria-hidden="true" className="px-0.5 text-[var(--color-text-muted)]">
              |
            </span>
          )}
          <button
            type="button"
            lang={l}
            aria-label={t(`lang.${l}`)}
            aria-pressed={lang === l}
            onClick={() => setLang(l)}
            className={`rounded px-1 py-0.5 ${
              lang === l ? 'font-semibold text-[var(--color-text)]' : 'text-[var(--color-text-muted)]'
            }`}
          >
            {l.toUpperCase()}
          </button>
        </span>
      ))}
    </div>
  )
}
