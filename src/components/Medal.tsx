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
