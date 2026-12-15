import type { BalanceIndicator } from '../../domain/balance'
import { useT } from '../../i18n'
import type { MessageKey } from '../../i18n'

export type ExcessChoice = 'none' | BalanceIndicator

export interface ExcessSwitchProps {
  /** Tous les shifts du mois sont attribués : sinon l'interrupteur reste grisé. */
  complete: boolean
  value: ExcessChoice
  onChange(value: ExcessChoice): void
}

const OPTIONS: { value: ExcessChoice; label: MessageKey }[] = [
  { value: 'none', label: 'excess.none' },
  { value: 'pctWeekend', label: 'stats.col.weekends' },
  { value: 'pctNight', label: 'stats.col.nuits' },
  { value: 'penibilite', label: 'stats.col.penibilite' },
]

const LEGEND: Record<BalanceIndicator, MessageKey> = {
  pctWeekend: 'excess.legend.pctWeekend',
  pctNight: 'excess.legend.pctNight',
  penibilite: 'excess.legend.penibilite',
}

/** Choix de l'indicateur d'excès affiché en dégradé dans la grille. */
export default function ExcessSwitch({ complete, value, onChange }: ExcessSwitchProps) {
  const t = useT()
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span id="excess-label" className="text-[13px] font-medium">
          {t('excess.label')}
        </span>
        <div
          role="radiogroup"
          aria-labelledby="excess-label"
          aria-disabled={!complete}
          className="inline-flex rounded-full bg-[var(--color-surface)] p-0.5"
        >
          {OPTIONS.map((o) => {
            const checked = value === o.value
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={checked}
                disabled={!complete}
                onClick={() => onChange(o.value)}
                className={`rounded-full px-3 py-1 text-[13px] font-medium transition-colors disabled:opacity-40 ${
                  checked
                    ? 'bg-[var(--color-accent)] text-white'
                    : 'text-[var(--color-accent)] active:opacity-60'
                }`}
              >
                {t(o.label)}
              </button>
            )
          })}
        </div>
      </div>
      {!complete && <p className="text-[13px] text-[var(--color-text-muted)]">{t('excess.unavailable')}</p>}
      {complete && value !== 'none' && (
        <p className="text-[13px] text-[var(--color-text-muted)]">{t(LEGEND[value])}</p>
      )}
    </div>
  )
}
