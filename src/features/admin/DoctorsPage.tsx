import { useCallback, useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { buttonClass, fieldClass } from '../../components/ui'
import {
  colorVar,
  doctorGroup,
  generateTempPassword,
  isShortNameTaken,
  nextColorKey,
  PALETTE_KEYS,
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
import { FULL_TIME_SHIFTS, yearlyLeaveDays } from '../../domain/leaveAllowance'
import DoctorRates from './DoctorRates'
import { errorMessage, LOCALES, useLang, useT } from '../../i18n'
import type { Lang, Message, MessageKey } from '../../i18n'

const labelClass = 'flex flex-col gap-1 text-sm text-[var(--color-text-muted)]'
const linkButtonClass = 'text-left text-[var(--color-accent)] disabled:opacity-50'
const dangerButtonClass = 'text-left text-[var(--color-danger)] disabled:opacity-50'
const ROLES: Doctor['role'][] = ['utilisateur', 'admin1', 'admin2']

const GROUPS: [DoctorGroup, MessageKey][] = [
  ['actif', 'doctors.group.actif'],
  ['exterieur', 'doctors.group.exterieur'],
  ['occasionnel', 'doctors.group.occasionnel'],
  ['parti', 'doctors.group.parti'],
]

const NAME_TAKEN_MESSAGE: Message = { key: 'doctors.error.nameTaken' }
const failure = (e: unknown) => errorMessage(e, 'doctors.error.generic')

interface Revealed {
  name: string
  password: string
}

export default function DoctorsPage() {
  const t = useT()
  const [doctors, setDoctors] = useState<AdminDoctor[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [creating, setCreating] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [revealed, setRevealed] = useState<Revealed | null>(null)
  const { doctor: me } = useAuth()
  const today = todayIso()

  const reload = useCallback(async () => {
    try {
      setDoctors(await listDoctorsForAdmin())
      setLoadError(false)
    } catch {
      setLoadError(true)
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
        <h1 className="text-2xl font-semibold">{t('manage.doctors')}</h1>
        {!creating && (
          <button type="button" onClick={() => setCreating(true)} className={linkButtonClass}>
            {t('doctors.new')}
          </button>
        )}
      </header>

      {loadError && (
        <p role="alert" className="text-sm text-[var(--color-danger)]">
          {t('doctors.loadError')}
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
        GROUPS.map(([group, titleKey]) => {
          const list = doctors.filter((d) => doctorGroup(d, today) === group)
          if (list.length === 0) return null
          return (
            <section key={group} aria-labelledby={`groupe-${group}`} className="flex flex-col gap-2">
              <h2 id={`groupe-${group}`} className="px-1 text-sm text-[var(--color-text-muted)]">
                {t(titleKey)}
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

/** « décembre 2026 » à partir d'une date AAAA-MM-JJ. */
function lastMonthLabel(endDate: string, lang: Lang): string {
  const [y, m] = endDate.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(LOCALES[lang], { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

function DoctorRow({ doctor, open, onToggle }: { doctor: AdminDoctor; open: boolean; onToggle(): void }) {
  const t = useT()
  const { lang } = useLang()
  const departed = doctor.endDate !== null
  const details = [
    departed ? t('doctors.departedLastMonth', { month: lastMonthLabel(doctor.endDate!, lang) }) : null,
    doctor.shortName,
    doctor.isExternal ? t('doctors.external') : t(`role.${doctor.role}`),
    doctor.isOccasional ? t('doctors.occasionalLower') : null,
    doctor.email,
    doctor.fixedDays ? t('doctors.fixedDaysLower') : null,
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
        <span className={departed ? 'text-[var(--color-danger)]' : undefined}>{doctor.displayName}</span>
        <span className="truncate text-sm text-[var(--color-text-muted)]">{details.join(' · ')}</span>
      </span>
    </button>
  )
}

function ColorPicker({ value, onChange }: { value: string; onChange(key: string): void }) {
  const t = useT()
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm text-[var(--color-text-muted)]">{t('doctors.color')}</legend>
      <div className="flex flex-wrap gap-2">
        {PALETTE_KEYS.map((k) => (
          <button
            key={k}
            type="button"
            aria-label={t('doctors.colorN', { n: k })}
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
  const t = useT()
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
        {t('doctors.tempPasswordOf', { name })}
      </p>
      <code className="select-all text-xl font-semibold tracking-wider">{password}</code>
      <div className="flex gap-6">
        <button type="button" onClick={copy} className={linkButtonClass}>
          {copied ? t('doctors.copied') : t('doctors.copy')}
        </button>
        <button type="button" onClick={onClose} className={linkButtonClass}>
          {t('common.close')}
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
  const t = useT()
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
  const [error, setError] = useState<Message | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const displayName = `${firstName.trim()} ${lastName.trim()}`.trim()
    if (isShortNameTaken(shortName, doctors)) {
      setError(NAME_TAKEN_MESSAGE)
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
      setError(failure(err))
      setBusy(false)
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4 rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-4"
    >
      <h2 className="text-lg font-semibold">{t('doctors.new')}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={labelClass}>
          {t('doctors.firstName')}
          <input required value={firstName} onChange={(e) => setFirstName(e.target.value)} className={fieldClass} />
        </label>
        <label className={labelClass}>
          {t('doctors.lastName')}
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
        {t('doctors.shortName')}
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
        {t('doctors.externalCheckbox')}
      </label>
      {!external && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            {t('login.email')}
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={fieldClass}
            />
          </label>
          <label className={labelClass}>
            {t('doctors.role')}
            <select value={role} onChange={(e) => setRole(e.target.value as Doctor['role'])} className={fieldClass}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(`role.${r}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <label className={labelClass}>
        {t('doctors.startDate')}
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
          {t('doctors.tempPasswordNote')}
        </p>
      )}
      {error && <ErrorText>{t(error.key, error.params)}</ErrorText>}
      <div className="flex items-center gap-6">
        <button type="submit" disabled={busy} className={`${buttonClass} sm:w-auto`}>
          {t('doctors.create')}
        </button>
        <button type="button" onClick={onCancel} className={linkButtonClass}>
          {t('common.cancel')}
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
  const t = useT()
  const [displayName, setDisplayName] = useState(doctor.displayName)
  const [shortName, setShortName] = useState(doctor.shortName)
  const [color, setColor] = useState(doctor.color)
  const [role, setRole] = useState(doctor.role)
  const [fixedDays, setFixedDays] = useState(doctor.fixedDays)
  const [isOccasional, setIsOccasional] = useState(doctor.isOccasional)
  const [monthlyShifts, setMonthlyShifts] = useState(doctor.monthlyShifts == null ? '' : String(doctor.monthlyShifts))
  const [confirmDeparture, setConfirmDeparture] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [endDate, setEndDate] = useState(today)
  const [password, setPassword] = useState<string | null>(null)
  const [error, setError] = useState<Message | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      await action()
      await onChanged()
    } catch (err) {
      setError(failure(err))
    }
    setBusy(false)
  }

  function onSave(e: FormEvent) {
    e.preventDefault()
    if (isShortNameTaken(shortName, doctors, doctor.id)) {
      setError(NAME_TAKEN_MESSAGE)
      return
    }
    void run(async () => {
      await updateDoctor(doctor.id, { displayName: displayName.trim(), shortName, color, role,
        fixedDays,
        isOccasional,
        monthlyShifts: monthlyShifts === '' ? null : Number(monthlyShifts),
      })
      setSaved(true)
    })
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
    ? { open: t('doctors.removeLogin'), confirm: t('doctors.removeLoginConfirm'), action: removeLogin,
        question: t('doctors.removeLoginQuestion', { name: doctor.displayName }) }
    : doctor.isExternal
      ? { open: t('doctors.markDeparted'), confirm: t('doctors.markDepartedConfirm'), action: markDeparted,
          question: t('doctors.markDepartedQuestion', { name: doctor.displayName }) }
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
    <>
      <form onSubmit={onSave} className="flex flex-col gap-4 px-4 pb-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            {t('doctors.fullName')}
            <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={fieldClass} />
          </label>
          <label className={labelClass}>
            {t('doctors.shortName')}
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
            {t('doctors.role')}
            <select
              value={role}
              disabled={isSelf}
              onChange={(e) => setRole(e.target.value as Doctor['role'])}
              className={`${fieldClass} disabled:opacity-50`}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(`role.${r}`)}
                </option>
              ))}
            </select>
          </label>
        )}
        {/* Un médecin extérieur (sans login) est déjà hors statistiques : la case n'a pas de sens pour lui. */}
        {!doctor.isExternal && (
          <label className="flex items-center gap-3">
            <input type="checkbox" checked={isOccasional} onChange={(e) => setIsOccasional(e.target.checked)} />
            {t('doctors.occasional')}
          </label>
        )}
        {!doctor.isExternal && isOccasional && <p className="-mt-2 text-sm text-[var(--color-text-muted)]">{t('doctors.outOfStats')}</p>}
        {/* Base des jours de congé de l'année ; sans objet pour un médecin hors statistiques. */}
        {!doctor.isExternal && !isOccasional && (
          <label className={labelClass}>
            {t('doctors.monthlyShifts', { n: FULL_TIME_SHIFTS })}
            <input
              type="number"
              inputMode="decimal"
              min={0.5}
              max={31}
              step={0.5}
              value={monthlyShifts}
              onChange={(e) => setMonthlyShifts(e.target.value)}
              className={fieldClass}
            />
            {yearlyLeaveDays(Number(monthlyShifts)) !== null && (
              <span>{t('doctors.leaveDays', { n: yearlyLeaveDays(Number(monthlyShifts))! })}</span>
            )}
          </label>
        )}
        <ColorPicker value={color} onChange={setColor} />
        <label className="flex items-center gap-3">
          <input type="checkbox" checked={fixedDays} onChange={(e) => setFixedDays(e.target.checked)} />
          {t('doctors.fixedDays')}
        </label>
        {error && <ErrorText>{t(error.key, error.params)}</ErrorText>}
        {saved && !error && (
          <p role="status" className="text-sm text-[var(--color-success)]">
            {t('doctors.saved')}
          </p>
        )}
        <button type="submit" disabled={busy} className={`${buttonClass} sm:w-auto sm:self-start`}>
          {t('common.save')}
        </button>

        {password && (
          <PasswordReveal name={doctor.displayName} password={password} onClose={() => setPassword(null)} />
        )}

        {(doctor.hasLogin || departure || !isSelf) && (
          <div className="flex flex-col gap-3 pt-2">
            {doctor.hasLogin && (
              <button type="button" disabled={busy} onClick={onReset} className={linkButtonClass}>
                {t('doctors.resetPassword')}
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
                {t('doctors.selfNote')}
              </p>
            )}
            {!isSelf && !confirmDelete && (
              <button type="button" disabled={busy} onClick={() => setConfirmDelete(true)} className={dangerButtonClass}>
                {t('doctors.deleteForever')}
              </button>
            )}
            {!isSelf && confirmDelete && (
              <div
                role="alertdialog"
                aria-labelledby={`suppr-${doctor.id}`}
                className="flex flex-col gap-3 rounded-[var(--radius-md)] bg-[var(--color-bg)] p-4 shadow-[var(--shadow-soft)]"
              >
                <p id={`suppr-${doctor.id}`}>
                  {t('doctors.deleteQuestion', { name: doctor.displayName })}
                </p>
                <p className="text-sm text-[var(--color-text-muted)]">
                  {t('doctors.deleteHint')}
                </p>
                <div className="flex gap-6">
                  <button type="button" disabled={busy} onClick={onDelete} className={dangerButtonClass}>
                    {t('doctors.deleteConfirm')}
                  </button>
                  <button type="button" onClick={() => setConfirmDelete(false)} className={linkButtonClass}>
                    {t('common.cancel')}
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
                  {t('doctors.endDate')}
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
                    {t('common.cancel')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </form>
      {/* Hors du formulaire : son propre formulaire d'ajout. Page réservée aux admins ; la base refuse les autres. */}
      <DoctorRates doctorId={doctor.id} today={today} />
    </>
  )
}
