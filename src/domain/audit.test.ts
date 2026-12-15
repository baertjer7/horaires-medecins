import { describe, expect, it } from 'vitest'
import { actorLabel, describeAudit, tableLabel } from './audit'
import type { AuditEntry } from './audit'

const ctx = { doctorsById: new Map([['a', { shortName: 'Alpha' }], ['b', { shortName: 'Bravo' }]]) }
const entry = (over: Partial<AuditEntry>): AuditEntry => ({
  id: 1, at: '2027-03-12T14:05:00', actor: null, actorDoctorId: null, tableName: 'assignments', rowId: null,
  action: 'UPDATE', before: null, after: null, ...over,
})

describe('describeAudit', () => {
  it('affiche un shift avec le code de la langue (D1 en néerlandais, J3 → X)', () => {
    const e = entry({
      before: { date: '2027-03-14', post: 'J1', doctor_id: 'a' },
      after: { date: '2027-03-14', post: 'J1', doctor_id: 'b' },
    })
    expect(describeAudit(e, ctx)).toBe('Shift 14/03 J1 : Alpha → Bravo')
    expect(describeAudit(e, ctx, 'nl')).toBe('Shift 14/03 D1: Alpha → Bravo')
    expect(describeAudit({ ...e, before: null, after: { ...e.after, post: 'J3' } }, ctx, 'nl')).toBe('Shift 14/03 X: — → Bravo')
  })

  it('traduit statuts, rôles et champs d’une fiche médecin', () => {
    const month = entry({
      tableName: 'months', before: { year: 2027, month: 3, status: 'preparation' }, after: { year: 2027, month: 3, status: 'publie' },
    })
    expect(describeAudit(month, ctx)).toBe('Mois 03/2027 : préparation → publié')
    expect(describeAudit(month, ctx, 'nl')).toBe('Maand 03/2027: In voorbereiding → Gepubliceerd')

    const doctor = entry({
      tableName: 'doctors',
      before: { short_name: 'Alpha', role: 'utilisateur', is_external: false, user_id: null },
      after: { short_name: 'Alpha', role: 'admin1', is_external: true, user_id: 'u' },
    })
    expect(describeAudit(doctor, ctx)).toBe('Médecin Alpha : rôle utilisateur → admin 1, extérieur non → oui, accès créé')
    expect(describeAudit(doctor, ctx, 'nl')).toBe('Arts Alpha: rol Gebruiker → Admin 1, toegelaten arts neen → ja, toegang aangemaakt')
  })

  it('échanges, congés et alertes en néerlandais', () => {
    const exchange = entry({
      tableName: 'exchange_requests', before: { status: 'ouverte', kind: 'cession', requester_id: 'a' },
      after: { status: 'conclue', kind: 'cession', requester_id: 'a', taker_id: 'b' },
    })
    expect(describeAudit(exchange, ctx, 'nl')).toBe('Overdracht van Alpha: Open → Afgerond (overgenomen door Bravo)')
    const leave = entry({ tableName: 'leave_requests', action: 'INSERT', after: { doctor_id: 'a', start_date: '2027-03-01', end_date: '2027-03-05' } })
    expect(describeAudit(leave, ctx, 'nl')).toBe('Verlof Alpha 01/03–05/03: aangevraagd')
    const alert = entry({ tableName: 'alert_dismissals', action: 'INSERT', after: { doctor_id: 'a', date: '2027-03-01', comment: 'ok' } })
    expect(describeAudit(alert, ctx, 'nl')).toBe('Melding weggenomen: Alpha 01/03 (ok)')
  })

  it('tarifs horaires : ajout, modification, suppression', () => {
    const row = { doctor_id: 'a', rate: '95.50', valid_from: '2027-03-01' }
    expect(describeAudit(entry({ tableName: 'doctor_rates', action: 'INSERT', after: row }), ctx)).toBe(
      'Tarif horaire ajouté : Alpha, 95,50\u00a0€/h à partir du 01/03',
    )
    expect(describeAudit(entry({ tableName: 'doctor_rates', before: row, after: { ...row, rate: '100' } }), ctx)).toBe(
      'Tarif horaire modifié : Alpha, 100\u00a0€/h à partir du 01/03',
    )
    expect(describeAudit(entry({ tableName: 'doctor_rates', action: 'DELETE', before: row }), ctx, 'nl')).toBe(
      'Uurtarief verwijderd: Alpha, 95,50\u00a0€/u vanaf 01/03',
    )
    expect(tableLabel('doctor_rates', 'nl')).toBe('Uurtarief')
  })

  it('statuts d’une sélection en néerlandais : Gekozen / Niet gekozen', () => {
    const offer = (before: string, after: string) =>
      entry({ tableName: 'exchange_offers', before: { status: before, offerer_id: 'a' }, after: { status: after, offerer_id: 'a' } })
    expect(describeAudit(offer('proposee', 'retenue'), ctx, 'nl')).toBe('Aanbod van Alpha: Voorgesteld → Gekozen')
    expect(describeAudit(offer('proposee', 'ecartee'), ctx, 'nl')).toBe('Aanbod van Alpha: Voorgesteld → Niet gekozen')
  })

  it('libellés de table et auteur', () => {
    expect(tableLabel('exchange_offers', 'nl')).toBe('Ruilaanbod')
    expect(tableLabel('inconnue', 'nl')).toBe('inconnue')
    expect(actorLabel({ actor: null, actorDoctorId: null }, new Map(), new Map(), 'nl')).toBe('Systeem')
    expect(actorLabel({ actor: 'u', actorDoctorId: null }, new Map(), new Map(), 'nl')).toBe('Verwijderd account')
  })
})
