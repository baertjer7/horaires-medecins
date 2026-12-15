import { Component } from 'react'
import type { ReactNode } from 'react'
import { useT } from '../i18n'
import { primaryPill } from '../features/leave/shared'

function Failure() {
  const t = useT()
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <p className="text-[var(--color-text-muted)]">{t('common.loadFailed')}</p>
      <button type="button" className={primaryPill} onClick={() => location.reload()}>
        {t('common.reload')}
      </button>
    </div>
  )
}

/** Attrape l'échec d'un chargement différé (réseau coupé, paquet renouvelé) : message et bouton « Recharger ». */
export default class ChunkErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? <Failure /> : this.props.children
  }
}
