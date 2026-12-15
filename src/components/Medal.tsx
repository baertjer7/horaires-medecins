import { MEDAL_EMOJI } from '../domain/medals'
import type { Medal as MedalKind } from '../domain/medals'
import { useT } from '../i18n'

/** Médaille d'un férié : l'émoji est décoratif, le nom (Or / Argent / Bronze) est dit en texte caché. */
export default function Medal({ medal, showName = false }: { medal: MedalKind; showName?: boolean }) {
  const t = useT()
  return (
    <>
      <span aria-hidden="true">{MEDAL_EMOJI[medal]}</span>
      <span className={showName ? 'ml-1' : 'sr-only'}>{t(`medal.${medal}`)}</span>
    </>
  )
}

/**
 * Médailles d'un férié : une seule si le jour et la nuit sont pareils ; aux réveillons du 24 et du 31 décembre,
 * Argent le jour puis Or la nuit (le sens est dit en texte caché).
 */
export function HolidayMedal({ medal, dayMedal, nightMedal }: { medal: MedalKind; dayMedal: MedalKind; nightMedal: MedalKind }) {
  const t = useT()
  if (dayMedal === nightMedal) return <Medal medal={medal} />
  return (
    <>
      <span aria-hidden="true">
        {MEDAL_EMOJI[dayMedal]}
        {MEDAL_EMOJI[nightMedal]}
      </span>
      <span className="sr-only">{t('medal.split', { day: t(`medal.${dayMedal}`), night: t(`medal.${nightMedal}`) })}</span>
    </>
  )
}
