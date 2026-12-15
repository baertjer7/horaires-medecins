import { useId } from 'react'
import type { Assignment, Doctor } from '../../domain/types'
import NewRequestForm from './NewRequestForm'

export interface NewRequestDialogProps {
  /** Le shift du médecin connecté à échanger ou céder. */
  assignment: Assignment
  doctors: Doctor[]
  meId: string
  onClose(): void
  onCreated(): void
}

/** Nouvelle demande dans un panneau modal (bas d'écran, centré sur grand écran). */
export default function NewRequestDialog({ assignment, doctors, meId, onClose, onCreated }: NewRequestDialogProps) {
  const titleId = `${useId()}-title`
  return (
    <>
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-30 bg-black/20" />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="fixed inset-x-0 bottom-0 z-40 flex max-h-[85vh] flex-col gap-4 overflow-y-auto rounded-t-[var(--radius-lg)] bg-[var(--color-bg)] px-4 pb-[calc(var(--space-6)+env(safe-area-inset-bottom))] pt-4 shadow-[var(--shadow-soft)] lg:inset-x-auto lg:bottom-auto lg:left-1/2 lg:top-1/2 lg:w-[420px] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-[var(--radius-lg)] lg:pb-4"
      >
        <NewRequestForm
          assignment={assignment}
          doctors={doctors}
          meId={meId}
          titleId={titleId}
          onClose={onClose}
          onCreated={onCreated}
        />
      </section>
    </>
  )
}
