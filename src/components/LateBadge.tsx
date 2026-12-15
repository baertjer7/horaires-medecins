import type { ReactNode } from 'react'

/** Pastille ambre « dernière minute » : un signal pour l'admin, jamais une priorité. */
export default function LateBadge({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span className={`rounded-full bg-[color-mix(in_srgb,var(--color-late)_28%,transparent)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-late-ink)] ${className}`}>
      {children}
    </span>
  )
}
