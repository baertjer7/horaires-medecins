import { useCallback, useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { buttonClass, fieldClass } from '../../components/ui'
import {
  colorVar,
  doctorGroup,
  generateTempPassword,
  isShortNameTaken,
  NAME_TAKEN,
  nextColorKey,
  PALETTE_KEYS,
  ROLE_LABELS,
  todayIso,
} from '../../domain/doctors'
import type { DoctorGroup } from '../../domain/doctors'
import type { Doctor } from '../../domain/types'
import {
  createDoctor,
  createExternal,
  deleteDoctor,
  listDoctorsForAdmin,
  markDeparted,
  removeLogin,
  resetPassword,
  updateDoctor,
} from '../../lib/api/doctors'
import type { AdminDoctor } from '../../lib/api/doctors'

const labelClass = 'flex flex-col gap-1 text-sm text-[var(--color-text-muted)]'
const linkButtonClass = 'text-left text-[var(--color-accent)] disabled:opacity-50'
const dangerButtonClass = 'text-left text-[var(--color-danger)] disabled:opacity-50'
const ROLES = Object.keys(ROLE_LABELS) as Doctor['role'][]

const GROUPS: [DoctorGroup, string][] = [
  ['actif', 'Actifs'],
  ['exterieur', 'Extérieurs'],
  ['parti', 'Partis'],
]

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Opération impossible pour le moment. Réessayez.'
}

interface Revealed {
  name: string
  password: string
}

export default function DoctorsPage() {
  const [doctors, setDoctors] = useState<AdminDoctor[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [revealed, setRevealed] = useState<Revealed | null>(null)
  const { doctor: me } = useAuth()
  const today = todayIso()

  const reload = useCallback(async () => {
    try {
      setDoctors(await listDoctorsForAdmin())
      setLoadError(null)
    } catch {
      setLoadError('Impossible de charger les médecins.')
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  async function afterCreate(name: string, password: string | null) {
    setCreating(false)
    if (password) setRevealed({ name, password })
    await reload()
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Médecins</h1>
        {!creating && (
          <button type="button" onClick={() => setCreating(true)} className={linkButtonClass}>
            Nouveau médecin
          </button>
        )}
      </header>

      {loadError && (
        <p role="alert" className="text-sm text-[var(--color-danger)]">
          {loadError}
        </p>
      )}

      {revealed && <PasswordReveal {...revealed} onClose={() => setRevealed(null)} />}

      {creating && doctors && (
        <NewDoctorForm
          doctors={doctors}
          today={today}
          onCancel={() => setCreating(false)}
          onCreated={afterCreate}
        />
      )}

      {doctors &&
        GROUPS.map(([group, title]) => {
          const list = doctors.filter((d) => doctorGroup(d, today) === group)
          if (list.length === 0) return null
          return (
            <section key={group} aria-labelledby={`groupe-${group}`} className="flex flex-col gap-2">
              <h2 id={`groupe-${group}`} className="px-1 text-sm text-[var(--color-text-muted)]">
                {title}
              </h2>
              <ul className="overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)]">
                {list.map((d) => (
                  <li key={d.id} className="border-b border-[var(--color-separator)] last:border-b-0">
                    <DoctorRow
                      doctor={d}
                      open={selectedId === d.id}
                      onToggle={() => setSelectedId(selectedId === d.id ? null : d.id)}
                    />
                    {selectedId === d.id && (
                      <DoctorEditor
                        doctor={d}
                        doctors={doctors}
                        today={today}
                        isSelf={d.id === me?.id}
                        onChanged={reload}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
    </div>
  )
}

function Swatch({ color }: { color: string }) {
  return (
    <span
      aria-hidden
      className="inline-block size-4 shrink-0 rounded-full"
      style={{ background: colorVar(color) }}
    />
  )
}

function DoctorRow({ doctor, open, onToggle }: { doctor: AdminDoctor; open: boolean; onToggle(): void }) {
  const details = [
    doctor.shortName,
    doctor.isExternal ? 'extérieur' : ROLE_LABELS[doctor.role],
    doctor.email,
    doctor.fixedDays ? 'jours fixes' : null,
  ].filter(Boolean)
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="flex w-full items-center gap-3 px-4 py-3 text-left"
    >
      <Swatch color={doctor.color} />
      <span className="flex min-w-0 flex-col">
        <span>{doctor.displayName}</span>
        <span className="truncate text-sm text-[var(--color-text-muted)]">{details.join(' · ')}</span>
      </span>
    </button>
  )
}

function ColorPicker({ value, onChange }: { value: string; onChange(key: string): void }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm text-[var(--color-text-muted)]">Couleur</legend>
      <div className="flex flex-wrap gap-2">
        {PALETTE_KEYS.map((k) => (
          <button
            key={k}
            type="button"
            aria-label={`Couleur ${k}`}
            aria-pressed={value === k}
            onClick={() => onChange(k)}
            className={`size-7 rounded-full ${
              value === k ? 'ring-2 ring-[var(--color-text)] ring-offset-2 ring-offset-[var(--color-bg)]' : ''
            }`}
            style={{ background: colorVar(k) }}
          />
        ))}
      </div>
    </fieldset>
  )
}

function ErrorText({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm text-[var(--color-danger)]">
      {children}
    </p>
  )
}

function PasswordReveal({ name, password, onClose }: Revealed & { onClose(): void }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(password)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-soft)]"
    >
      <p className="text-sm text-[var(--color-text-muted)]">
        Mot de passe provisoire de {name}. Il ne sera plus affiché : copiez-le et transmettez-le.
      </p>
      <code className="select-all text-xl font-semibold tracking-wider">{password}</code>
      <div className="flex gap-6">
        <button type="button" onClick={copy} className={linkButtonClass}>
          {copied ? 'Copié' : 'Copier'}
        </button>
        <button type="button" onClick={onClose} className={linkButtonClass}>
          Fermer
        </button>
      </div>
    </div>
  )
}

function NewDoctorForm({
  doctors,
  today,
  onCancel,
  onCreated,
}: {
  doctors: AdminDoctor[]
  today: string
  onCancel(): void
  onCreated(name: string, password: string | null): Promise<void>
}) {
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [shortName, setShortName] = useState('')
  const [shortNameEdited, setShortNameEdited] = useState(false)
  const [external, setExternal] = useState(false)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Doctor['role']>('utilisateur')
  const [startDate, setStartDate] = useState(today)
  const [color, setColor] = useState(() =>
    nextColorKey(doctors.filter((d) => doctorGroup(d, today) !== 'parti').map((d) => d.color)),
  )
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const displayName = `${firstName.trim()} ${lastName.trim()}`.trim()
    if (isShortNameTaken(shortName, doctors)) {
      setError(NAME_TAKEN)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const base = { displayName, shortName: shortName.trim(), color, startDate }
      if (external) {
        await createExternal(base)
        await onCreated(displayName, null)
      } else {
        const tempPassword = generateTempPassword()
        await createDoctor({ ...base, email: email.trim(), role, tempPassword })
        await onCreated(displayName, tempPassword)
      }
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4 rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-4"
    >
      <h2 className="text-lg font-semibold">Nouveau médecin</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={labelClass}>
          Prénom
          <input required value={firstName} onChange={(e) => setFirstName(e.target.value)} className={fieldClass} />
        </label>
        <label className={labelClass}>
          Nom
          <input
            required
            value={lastName}
            onChange={(e) => {
              setLastName(e.target.value)
              if (!shortNameEdited) setShortName(e.target.value.trim())
            }}
            className={fieldClass}
          />
        </label>
      </div>
      <label className={labelClass}>
        Nom dans la grille
        <input
          required
          maxLength={30}
          value={shortName}
          onChange={(e) => {
            setShortName(e.target.value)
            setShortNameEdited(true)
          }}
          className={fieldClass}
        />
      </label>
      <label className="flex items-center gap-3">
        <input type="checkbox" checked={external} onChange={(e) => setExternal(e.target.checked)} />
        Médecin extérieur (sans login)
      </label>
      {!external && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            E-mail
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={fieldClass}
            />
          </label>
          <label className={labelClass}>
            Rôle
            <select value={role} onChange={(e) => setRole(e.target.value as Doctor['role'])} className={fieldClass}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <label className={labelClass}>
        Date d'arrivée
        <input
          type="date"
          required
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className={fieldClass}
        />
      </label>
      <ColorPicker value={color} onChange={setColor} />
      {!external && (
        <p className="text-sm text-[var(--color-text-muted)]">
          Un mot de passe provisoire sera généré et affiché une seule fois.
        </p>
      )}
      {error && <ErrorText>{error}</ErrorText>}
      <div className="flex items-center gap-6">
        <button type="submit" disabled={busy} className={`${buttonClass} sm:w-auto`}>
          Créer
        </button>
        <button type="button" onClick={onCancel} className={linkButtonClass}>
          Annuler
        </button>
      </div>
    </form>
  )
}

function DoctorEditor({
  doctor,
  doctors,
  today,
  isSelf,
  onChanged,
}: {
  doctor: AdminDoctor
  doctors: AdminDoctor[]
  today: string
  /** Fiche de l'admin connecté : ni changement de rôle ni suppression de login. */
  isSelf: boolean
  onChanged(): Promise<void>
}) {
  const [displayName, setDisplayName] = useState(doctor.displayName)
  const [shortName, setShortName] = useState(doctor.shortName)
  const [color, setColor] = useState(doctor.color)
  const [role, setRole] = useState(doctor.role)
  const [fixedDays, setFixedDays] = useState(doctor.fixedDays)
  const [confirmDeparture, setConfirmDeparture] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [endDate, setEndDate] = useState(today)
  const [password, setPassword] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      await onChanged()
    } catch (err) {
      setError(errorMessage(err))
    }
    setBusy(false)
  }

  function onSave(e: FormEvent) {
    e.preventDefault()
    if (isShortNameTaken(shortName, doctors, doctor.id)) {
      setError(NAME_TAKEN)
      return
    }
    void run(() => updateDoctor(doctor.id, { displayName: displayName.trim(), shortName, color, role, fixedDays }))
  }

  function onReset() {
    const temp = generateTempPassword()
    void run(async () => {
      await resetPassword(doctor.id, temp)
      setPassword(temp)
    })
  }

  // Avec login : supprimer le login fixe aussi la date de départ.
  // Extérieur (sans login) : seule la date de départ est enregistrée.
  const departure = doctor.hasLogin
    ? { open: 'Supprimer le login', confirm: 'Confirmer la suppression', action: removeLogin,
        question: `Supprimer le login de ${doctor.displayName} ? Sa fiche et son historique sont conservés.` }
    : doctor.isExternal
      ? { open: 'Marquer comme parti', confirm: 'Confirmer le départ', action: markDeparted,
          question: `Marquer ${doctor.displayName} comme parti ? Sa fiche et son historique sont conservés.` }
      : null

  function onDeparture() {
    if (!departure) return
    void run(async () => {
      await departure.action(doctor.id, endDate)
      setConfirmDeparture(false)
    })
  }

  // Après succès, la liste est rechargée et la fiche disparaît ; en cas de refus (historique), le
  // message s'affiche dans la fiche et la confirmation se referme.
  function onDelete() {
    void run(async () => {
      try {
        await deleteDoctor(doctor.id)
      } catch (err) {
        setConfirmDelete(false)
        throw err
      }
    })
  }

  return (
    <form onSubmit={onSave} className="flex flex-col gap-4 px-4 pb-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={labelClass}>
          Nom complet
          <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={fieldClass} />
        </label>
        <label className={labelClass}>
          Nom dans la grille
          <input
            required
            maxLength={30}
            value={shortName}
            onChange={(e) => setShortName(e.target.value)}
            className={fieldClass}
          />
        </label>
      </div>
      {!doctor.isExternal && (
        <label className={labelClass}>
          Rôle
          <select
            value={role}
            disabled={isSelf}
            onChange={(e) => setRole(e.target.value as Doctor['role'])}
            className={`${fieldClass} disabled:opacity-50`}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
      )}
      <ColorPicker value={color} onChange={setColor} />
      <label className="flex items-center gap-3">
        <input type="checkbox" checked={fixedDays} onChange={(e) => setFixedDays(e.target.checked)} />
        Jours fixes
      </label>
      {error && <ErrorText>{error}</ErrorText>}
      <button type="submit" disabled={busy} className={`${buttonClass} sm:w-auto sm:self-start`}>
        Enregistrer
      </button>

      {password && (
        <PasswordReveal name={doctor.displayName} password={password} onClose={() => setPassword(null)} />
      )}

      {(doctor.hasLogin || departure || !isSelf) && (
        <div className="flex flex-col gap-3 pt-2">
          {doctor.hasLogin && (
            <button type="button" disabled={busy} onClick={onReset} className={linkButtonClass}>
              Réinitialiser le mot de passe
            </button>
          )}
          {departure && !confirmDeparture && (
            <button
              type="button"
              disabled={busy || isSelf}
              onClick={() => setConfirmDeparture(true)}
              className={dangerButtonClass}
            >
              {departure.open}
            </button>
          )}
          {isSelf && (
            <p className="text-sm text-[var(--color-text-muted)]">
              Votre propre rôle et votre propre login ne se modifient pas ici.
            </p>
          )}
          {!isSelf && !confirmDelete && (
            <button type="button" disabled={busy} onClick={() => setConfirmDelete(true)} className={dangerButtonClass}>
              Supprimer définitivement
            </button>
          )}
          {!isSelf && confirmDelete && (
            <div
              role="alertdialog"
              aria-labelledby={`suppr-${doctor.id}`}
              className="flex flex-col gap-3 rounded-[var(--radius-md)] bg-[var(--color-bg)] p-4 shadow-[var(--shadow-soft)]"
            >
              <p id={`suppr-${doctor.id}`}>
                Supprimer définitivement {doctor.displayName} ? Cette action est irréversible.
              </p>
              <p className="text-sm text-[var(--color-text-muted)]">
                Possible seulement sans historique (shifts, congés, échanges, alertes). Sinon, utilisez « Marquer comme
                parti » ou « Supprimer le login ».
              </p>
              <div className="flex gap-6">
                <button type="button" disabled={busy} onClick={onDelete} className={dangerButtonClass}>
                  Confirmer la suppression définitive
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className={linkButtonClass}>
                  Annuler
                </button>
              </div>
            </div>
          )}
          {departure && confirmDeparture && (
            <div
              role="alertdialog"
              aria-labelledby={`depart-${doctor.id}`}
              className="flex flex-col gap-3 rounded-[var(--radius-md)] bg-[var(--color-bg)] p-4 shadow-[var(--shadow-soft)]"
            >
              <p id={`depart-${doctor.id}`}>{departure.question}</p>
              <label className={labelClass}>
                Date de départ
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className={fieldClass}
                />
              </label>
              <div className="flex gap-6">
                <button
                  type="button"
                  disabled={busy || !endDate}
                  onClick={onDeparture}
                  className={dangerButtonClass}
                >
                  {departure.confirm}
                </button>
                <button type="button" onClick={() => setConfirmDeparture(false)} className={linkButtonClass}>
                  Annuler
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </form>
  )
}
