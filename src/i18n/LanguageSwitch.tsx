import { useLang, useT } from './index'
import type { Lang } from './index'

const LANGS: Lang[] = ['fr', 'nl']

/**
 * Sélecteur discret « FR | NL » : changement immédiat, mémorisé dans le navigateur.
 * `className` porte aussi l'affichage (`flex` par défaut ; `hidden lg:flex` dans la barre latérale).
 */
export default function LanguageSwitch({ className = 'flex' }: { className?: string }) {
  const { lang, setLang } = useLang()
  const t = useT()
  return (
    <div role="group" aria-label={t('lang.switch')} className={`items-center text-xs ${className}`}>
      {LANGS.map((l, i) => (
        <span key={l} className="flex items-center">
          {i > 0 && (
            <span aria-hidden="true" className="text-[var(--color-text-muted)]">
              |
            </span>
          )}
          {/* Nom accessible « NL — Nederlands » : il commence par le texte visible (commande vocale). */}
          <button
            type="button"
            lang={l}
            aria-label={`${l.toUpperCase()} — ${t(`lang.${l}`)}`}
            aria-pressed={lang === l}
            onClick={() => setLang(l)}
            className={`flex min-h-8 min-w-6 items-center justify-center rounded px-0.5 ${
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
