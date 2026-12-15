import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '../../i18n/fr'
import { nl } from '../../i18n/nl'
import { I18nProvider } from '../../i18n'
import type { Lang } from '../../i18n'
import Layout from '../../components/Layout'
import { FAQ as FAQ_FR } from './faq.fr'
import type { FaqEntry } from './faq.fr'
import { FAQ as FAQ_NL } from './faq.nl'
import HelpPage, { normalize } from './HelpPage'

const auth = vi.hoisted(() => ({ value: { doctor: null as unknown, isAdmin: false } }))
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => auth.value }))

function renderHelp(lang: Lang = 'fr') {
  localStorage.setItem('langue', lang)
  return render(
    <I18nProvider>
      <MemoryRouter>
        <HelpPage />
      </MemoryRouter>
    </I18nProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  auth.value = { doctor: { id: 'd1' }, isAdmin: false }
})

describe('contenu de la FAQ', () => {
  it('les deux langues ont les mêmes ids, dans le même ordre, sans doublon', () => {
    const idsFr = FAQ_FR.map((e) => e.id)
    expect(idsFr.length).toBeGreaterThan(20)
    expect(new Set(idsFr).size).toBe(idsFr.length)
    expect(FAQ_NL.map((e) => e.id)).toEqual(idsFr)
    expect(FAQ_NL.map((e) => e.audience)).toEqual(FAQ_FR.map((e) => e.audience))
  })

  it('chaque entrée a une question et une réponse', () => {
    for (const e of [...FAQ_FR, ...FAQ_NL]) {
      expect(e.q.trim().length, e.id).toBeGreaterThan(5)
      expect(e.a.trim().length, e.id).toBeGreaterThan(20)
    }
  })

  // Libellés de l'iPhone, d'Android et nom de l'app : ils ne viennent pas de nos dictionnaires.
  // Paires FR / NL dans le même ordre : la citation à la même position doit être la paire correspondante.
  const EXTERNAL: [string, string][] = [
    ['Partager', 'Deel'],
    ["Sur l'écran d'accueil", 'Zet op beginscherm'],
    ['Ajouter', 'Voeg toe'],
    ['Installer l’application', 'App installeren'],
    ["Ajouter à l'écran d'accueil", 'Toevoegen aan startscherm'],
    ['Wacht', 'Wacht'],
  ]
  // Libellés qui ne sont qu'un aria-label (jamais écrits à l'écran) : les citer induirait en erreur.
  const ARIA_ONLY = [
    'planning.highlighted', 'exchanges.offers', 'planning.previousMonth', 'planning.nextMonth',
    'planning.changeMonth', 'planning.export', 'leave.openCampaigns', 'leave.encode', 'grid.alert',
    'exchanges.tabs', 'nav.label', 'lang.switch', 'help.search',
  ]
  const QUOTE: Record<Lang, RegExp> = { fr: /«\s*([^»]+?)\s*»/g, nl: /["“„]([^"“”„]+)["”]/g }
  const clean = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ').replace(/[’‘]/g, "'").trim()

  /** Un libellé peut être cité entier, ou jusqu'à « · » ou « {param} » (titre du tableau, « Demander ce congé »). */
  function labelKeys(dict: Record<string, string>): Map<string, Set<string>> {
    const map = new Map<string, Set<string>>()
    const add = (label: string, key: string) => {
      const set = map.get(label) ?? new Set<string>()
      set.add(key)
      map.set(label, set)
    }
    for (const [key, raw] of Object.entries(dict)) {
      const v = clean(raw)
      add(v, key)
      add(clean(v.split(' · ')[0]), key)
      const beforeParam = clean(v.split('{')[0])
      if (beforeParam.length >= 8) add(clean(beforeParam.replace(/[\s:]+$/, '')), key)
    }
    return map
  }
  const knownLabels = (dict: Record<string, string>) => new Set(labelKeys(dict).keys())

  function quotes(faq: FaqEntry[], lang: Lang): { id: string; label: string }[] {
    return faq.flatMap((e) =>
      [...`${e.q}\n${e.a}`.matchAll(QUOTE[lang])].map((m) => ({ id: e.id, label: clean(m[1]) })),
    )
  }

  it.each([
    ['fr', FAQ_FR, fr, 0],
    ['nl', FAQ_NL, nl, 1],
  ] as const)('chaque libellé cité existe dans le dictionnaire, et n’est pas un aria-label seul (%s)', (lang, faq, dict, side) => {
    const keys = labelKeys(dict as Record<string, string>)
    const external = new Set(EXTERNAL.map((p) => clean(p[side])))
    const cited = quotes(faq, lang)
    expect(cited.length).toBeGreaterThan(40)
    expect(cited.filter((c) => !keys.has(c.label) && !external.has(c.label))).toEqual([])
    const ariaOnly = cited.filter((c) => {
      const k = keys.get(c.label)
      return k !== undefined && !external.has(c.label) && [...k].every((x) => ARIA_ONLY.includes(x))
    })
    expect(ariaOnly).toEqual([])
  })

  it('FR et NL citent les mêmes libellés, dans le même ordre, entrée par entrée', () => {
    const frKeys = labelKeys(fr)
    const nlKeys = labelKeys(nl)
    const problems: string[] = []
    FAQ_FR.forEach((e, i) => {
      const c = quotes([e], 'fr')
      const d = quotes([FAQ_NL[i]], 'nl')
      if (c.length !== d.length) {
        problems.push(`${e.id}: ${c.length} citations FR, ${d.length} NL`)
        return
      }
      c.forEach((f, j) => {
        const n = d[j]
        const pair = EXTERNAL.find((p) => clean(p[0]) === f.label)
        if (pair) {
          if (clean(pair[1]) !== n.label) problems.push(`${e.id} #${j}: « ${f.label} » ↔ "${n.label}"`)
          return
        }
        const a = frKeys.get(f.label)
        const b = nlKeys.get(n.label)
        if (!a || !b || ![...a].some((k) => b.has(k))) problems.push(`${e.id} #${j}: « ${f.label} » ↔ "${n.label}"`)
      })
    })
    expect(problems).toEqual([])
  })

  it('le test de citations repère un libellé inventé et un aria-label seul', () => {
    const cited = quotes([{ id: 'x', audience: 'all', q: 'q', a: 'Touchez « Bouton imaginaire ».' }], 'fr')
    expect(cited).toEqual([{ id: 'x', label: 'Bouton imaginaire' }])
    expect(knownLabels(fr).has('Bouton imaginaire')).toBe(false)
    expect(knownLabels(fr).has('Reçues')).toBe(true)
    expect(knownLabels(fr).has('Vers où on va')).toBe(true)
    expect(knownLabels(nl).has('Open aanvragen')).toBe(true)
    expect(labelKeys(fr).get('Médecins colorés')).toEqual(new Set(['planning.highlighted']))
    expect(quotes([{ id: 'x', audience: 'all', q: 'q', a: 'Tik op “Overnemen” of "Intrekken".' }], 'nl').map((c) => c.label)).toEqual([
      'Overnemen',
      'Intrekken',
    ])
  })

  it('les chiffres des cibles sont cités dans les deux langues', () => {
    const textFr = FAQ_FR.map((e) => e.a).join('\n')
    const textNl = FAQ_NL.map((e) => e.a).join('\n')
    for (const text of [textFr, textNl]) {
      expect(text).toContain('42')
      expect(text).toContain('168')
      expect(text).toMatch(/12 [hu]/)
      expect(text).toContain('1,00')
      expect(text).not.toContain('1,30')
      expect(text).not.toContain('1,29')
    }
  })
})

describe('HelpPage', () => {
  it('un utilisateur ne voit aucune entrée admin', () => {
    renderHelp()
    expect(screen.getByRole('heading', { name: 'Pour tous' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Pour les admins' })).not.toBeInTheDocument()
    for (const e of FAQ_FR) {
      if (e.audience === 'admin') expect(screen.queryByText(e.q)).not.toBeInTheDocument()
      else expect(screen.getByText(e.q)).toBeInTheDocument()
    }
  })

  it('un admin voit les deux sections', () => {
    auth.value = { doctor: { id: 'a1' }, isAdmin: true }
    renderHelp()
    expect(screen.getByRole('heading', { name: 'Pour tous' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Pour les admins' })).toBeInTheDocument()
    for (const e of FAQ_FR) expect(screen.getByText(e.q)).toBeInTheDocument()
  })

  it('en néerlandais, titres et sections suivent la langue', () => {
    auth.value = { doctor: { id: 'a1' }, isAdmin: true }
    renderHelp('nl')
    expect(screen.getByRole('heading', { name: 'Hulp' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Voor admins' })).toBeInTheDocument()
    expect(screen.getByText(FAQ_NL[0].q)).toBeInTheDocument()
  })

  it('rend les paragraphes, listes et étapes de la réponse', () => {
    renderHelp()
    const entry = FAQ_FR.find((e) => e.audience === 'all' && /^1\. /m.test(e.a))
    expect(entry).toBeDefined()
    const details = screen.getByText(entry!.q).closest('details') as HTMLElement
    expect(within(details).getAllByRole('listitem').length).toBeGreaterThan(1)
  })

  it('« échange » filtre sur la question ou la réponse, sans accents ni casse', async () => {
    renderHelp()
    const search = screen.getByRole('searchbox', { name: 'Rechercher dans l’aide' })
    const expected = FAQ_FR.filter((e) => e.audience === 'all' && normalize(`${e.q} ${e.a}`).includes('echange'))
    expect(expected.length).toBeGreaterThan(0)
    expect(expected.length).toBeLessThan(FAQ_FR.filter((e) => e.audience === 'all').length)
    for (const typed of ['échange', 'ECHANGE', 'Échange']) {
      await userEvent.clear(search)
      await userEvent.type(search, typed)
      expect(document.querySelectorAll('details')).toHaveLength(expected.length)
      for (const e of expected) expect(screen.getByText(e.q)).toBeInTheDocument()
    }
  })

  it('« ruil » filtre en néerlandais', async () => {
    renderHelp('nl')
    const search = screen.getByRole('searchbox', { name: 'Zoeken in de hulp' })
    await userEvent.type(search, 'ruil')
    const expected = FAQ_NL.filter((e) => e.audience === 'all' && normalize(`${e.q} ${e.a}`).includes('ruil'))
    expect(expected.length).toBeGreaterThan(0)
    expect(document.querySelectorAll('details')).toHaveLength(expected.length)
  })

  it('les entrées admin ne sont pas trouvées par un utilisateur', async () => {
    renderHelp()
    await userEvent.type(screen.getByRole('searchbox'), 'Excès')
    expect(screen.queryByText(FAQ_FR.find((e) => e.id === 'admin-exces')!.q)).not.toBeInTheDocument()
  })

  it('tous les mots saisis doivent être présents, dans n’importe quel ordre', async () => {
    renderHelp()
    const search = screen.getByRole('searchbox')
    await userEvent.type(search, 'échange pastille')
    const hits = FAQ_FR.filter((e) => e.audience === 'all' && ['echange', 'pastille'].every((w) => normalize(`${e.q} ${e.a}`).includes(w)))
    const onlyOne = FAQ_FR.filter((e) => e.audience === 'all' && normalize(`${e.q} ${e.a}`).includes('echange'))
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.length).toBeLessThan(onlyOne.length)
    expect(document.querySelectorAll('details')).toHaveLength(hits.length)
    await userEvent.clear(search)
    await userEvent.type(search, 'pastille échange')
    expect(document.querySelectorAll('details')).toHaveLength(hits.length)
  })

  it('aucun résultat : message, et une section vide disparaît', async () => {
    renderHelp()
    await userEvent.type(screen.getByRole('searchbox'), 'zzzzqqq')
    expect(screen.getByRole('status')).toHaveTextContent('Aucune question ne correspond.')
    expect(screen.queryByRole('heading', { name: 'Pour tous' })).not.toBeInTheDocument()
  })
})

describe('accès à l’aide', () => {
  function renderLayout(lang: Lang = 'fr') {
    localStorage.setItem('langue', lang)
    return render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/planning']}>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/planning" element={<p>page planning</p>} />
              <Route path="/aide" element={<p>page aide</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </I18nProvider>,
    )
  }

  it('le bouton « ? » de la bande mobile mène à #/aide', async () => {
    renderLayout()
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
    const button = screen.getAllByRole('link', { name: 'Aide' }).find((l) => !nav.contains(l)) as HTMLElement
    expect(button).toBeDefined()
    expect(button.className).toContain('min-h-11')
    expect(button).toHaveAttribute('href', '/aide')
    expect(button).toHaveTextContent('?')
    await userEvent.click(button)
    expect(screen.getByText('page aide')).toBeInTheDocument()
    expect(button).toHaveAttribute('aria-current', 'page')
  })

  it('la colonne de gauche (lg) a un lien « Aide » / « Hulp »', () => {
    renderLayout()
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
    expect(within(nav).getByRole('link', { name: 'Aide' })).toHaveAttribute('href', '/aide')
  })

  it('en néerlandais : « Hulp »', () => {
    renderLayout('nl')
    const nav = screen.getByRole('navigation', { name: 'Hoofdnavigatie' })
    expect(within(nav).getByRole('link', { name: 'Hulp' })).toHaveAttribute('href', '/aide')
    expect(screen.getAllByRole('link', { name: 'Hulp' })).toHaveLength(2)
  })
})
