// Vérification de largeur : aucun écran ne doit demander de glisser horizontalement sur téléphone.
// Sert dist-e2e/ (construit par `npm run test:largeur`), simule Supabase et parcourt chaque écran
// à 320 et 390 px, en français et en néerlandais. Code de sortie 1 au moindre débordement.
import { spawn } from 'node:child_process'
import net from 'node:net'
import { chromium } from 'playwright'
import { fr } from '../src/i18n/fr.ts'
import { nl } from '../src/i18n/nl.ts'
import { SUPABASE_URL, TODAY, interceptSupabase, session, storageKey } from './fixtures.mjs'

const WIDTHS = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
]
const LANGS = { fr, nl }

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
    srv.on('error', reject)
  })
}

async function startPreview() {
  const port = await freePort()
  const child = spawn('npx', ['vite', 'preview', '--outDir', 'dist-e2e', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    stdio: ['ignore', 'pipe', 'inherit'],
    detached: true, // groupe de processus propre : npx lance vite en sous-processus, qu'il faut aussi arrêter
  })
  await new Promise((resolve, reject) => {
    child.on('exit', (code) => reject(new Error(`vite preview s'est arrêté (code ${code})`)))
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes(String(port))) resolve()
    })
  })
  return { origin: `http://127.0.0.1:${port}`, stop: () => process.kill(-child.pid) }
}

/** Mesure, dans la page : débordement du document et des zones qui défilent horizontalement. */
function measure() {
  const problems = []
  const de = document.documentElement
  if (de.scrollWidth > window.innerWidth) {
    problems.push(`page : scrollWidth ${de.scrollWidth} > largeur ${window.innerWidth}`)
    // Nommer les coupables : les éléments les plus profonds qui dépassent à droite.
    const over = [...document.querySelectorAll('body *')].filter((el) => {
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.right > window.innerWidth + 0.5 && ![...el.children].some((c) => c.getBoundingClientRect().right > window.innerWidth + 0.5)
    })
    for (const el of over.slice(0, 5)) {
      const r = el.getBoundingClientRect()
      const cls = String(el.className ?? '').slice(0, 70)
      const text = (el.textContent ?? '').trim().slice(0, 40)
      problems.push(`  dépasse : <${el.tagName.toLowerCase()} class="${cls}"> « ${text} » jusqu'à ${Math.round(r.right)} px`)
    }
  }
  const describe = (el) => {
    const label = el.getAttribute('aria-label') ?? ''
    const cls = String(el.className ?? '').slice(0, 70)
    return `<${el.tagName.toLowerCase()}${label ? ` aria-label="${label}"` : ''} class="${cls}">`
  }
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el)
    if (cs.overflowX !== 'auto' && cs.overflowX !== 'scroll') continue
    if (cs.visibility === 'hidden' || el.getClientRects().length === 0) continue
    if (el.scrollWidth > el.clientWidth + 1) {
      problems.push(`${describe(el)} défile : scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`)
    }
  }
  return problems
}

const settle = async (page) => {
  // Une page qui rappelle le serveur en boucle n'est jamais « au repos » : on ne bloque pas dessus.
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => undefined)
  await page.waitForTimeout(250)
}

/**
 * Le contenu attendu est bien là : un écran vide, en chargement ou en erreur mesurerait « 0 débordement »
 * sans rien prouver. Titre visible, éléments attendus (`has`), ni texte de chargement ni alerte.
 */
async function missingContent(page, L, screen) {
  return page.evaluate(
    ([has, loading]) => {
      const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
      const problems = []
      if (![...document.querySelectorAll('h1')].some(visible)) problems.push('aucun titre h1 visible')
      for (const selector of has) {
        if (![...document.querySelectorAll(selector)].some(visible)) problems.push(`rien de visible pour « ${selector} »`)
      }
      for (const el of document.querySelectorAll('[role=alert]')) {
        if (visible(el)) problems.push(`alerte visible : « ${el.textContent.trim().slice(0, 80)} »`)
      }
      if ([...document.querySelectorAll('body *')].some((el) => el.children.length === 0 && visible(el) && el.textContent.trim() === loading)) {
        problems.push(`texte de chargement « ${loading} » encore visible`)
      }
      return problems
    },
    [screen.has ?? [], L['common.loading']],
  )
}

/** Les écrans à parcourir ; `setup` prépare l'état (onglet, mode, fenêtre ouverte) avant la mesure. */
function screens(L) {
  const tabs = async (page) => {
    const tabList = page.getByRole('tab')
    const n = await tabList.count()
    return { tabList, n }
  }
  return [
    { name: 'planning', hash: '#/planning', has: ['button.planning-post'] },
    {
      name: 'planning › mis en avant',
      hash: '#/planning',
      has: ['button.planning-post', 'section.fixed li'],
      setup: async (page) => {
        // Met plusieurs médecins en avant : la barre doit passer à la ligne.
        const cells = page.locator('button.planning-post')
        for (const i of [0, 1, 2, 3, 6, 7, 8, 11, 12, 13]) await cells.nth(i).click()
        await settle(page)
      },
    },
    {
      name: 'planning › Modifier',
      hash: '#/planning',
      has: ['button.planning-post', 'main table, main ul li'],
      setup: async (page) => {
        await page.getByRole('button', { name: L['planning.edit'], exact: true }).click()
        await settle(page)
      },
    },
    {
      name: 'planning › Modifier › Excès (nuits)',
      hash: '#/planning',
      has: ['button.planning-post[data-excess]'],
      setup: async (page) => {
        await page.getByRole('button', { name: L['planning.edit'], exact: true }).click()
        await settle(page)
        await page.getByRole('radio', { name: L['stats.col.nuits'], exact: true }).click()
        await settle(page)
      },
    },
    {
      name: 'planning › Modifier › bulle',
      hash: '#/planning',
      has: ['[role=dialog] button'],
      setup: async (page) => {
        await page.getByRole('button', { name: L['planning.edit'], exact: true }).click()
        await settle(page)
        await page.locator('button.planning-post').nth(9).click()
        await page.getByRole('dialog').waitFor()
      },
    },
    {
      name: 'planning › bulle › Donner des heures',
      hash: '#/planning',
      has: ['[role=dialog] button', 'button.planning-post[aria-label*="· "]'],
      setup: async (page) => {
        // Une de ses cases à venir ouvre la bulle ; le choix « Donner des heures » ajoute collègue et stepper d'heures.
        const mine = page.locator('button.planning-post[aria-label*=": Alba"]')
        await mine.last().click()
        await page.getByRole('radio', { name: L['exchanges.new.kind.don'], exact: true }).click({ force: true })
        await page.getByRole('combobox').first().selectOption({ index: 2 })
        await settle(page)
      },
    },
    {
      name: 'mes congés, bulle',
      hash: '#/mes-conges',
      has: ['[role=dialog] button', 'section[aria-labelledby="feries-du-mois"] li'],
      expectText: [L['leave.ask'].split('{')[0].trim()],
      setup: async (page) => {
        // Début puis fin, au doigt : fermer la première bulle ne doit pas décaler la case visée.
        const days = page.locator('button[aria-pressed]')
        await days.nth(9).click()
        await settle(page)
        await days.nth(18).click()
        await settle(page)
      },
    },
    { name: 'échanges', hash: '#/echanges', each: 'tab', has: ['[role=tab]', '[role=tabpanel]'] },
    {
      name: 'mes congés',
      hash: '#/mes-conges',
      has: ['main button', 'section[aria-labelledby="mes-feries"] li'],
      shot: { env: 'SHOT_FERIES', selector: 'section[aria-labelledby="mes-feries"]' },
      // « Pourquoi ? » ouvert : le contenu replié est mesuré aussi.
      setup: async (page) => {
        await page.locator('section[aria-labelledby="mes-feries"] summary').click()
      },
      // La carte est bien celle du médecin connecté, chargée (ni « Chargement », ni erreur).
      expectText: [L['advice.title'], L['advice.verdict.ok'], L['advice.why.holidays.ok']],
    },
    {
      name: 'aide',
      hash: '#/aide',
      has: ['main input[type=search]', 'main details'],
      setup: async (page) => {
        // Toutes les réponses ouvertes : les plus longues (NL, listes) doivent aussi tenir dans la largeur.
        await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)))
        await settle(page)
      },
    },
    { name: 'mot de passe', hash: '#/mot-de-passe', has: ['form input'] },
    { name: 'gestion', hash: '#/gestion', has: ['main ul li'] },
    { name: 'gestion › statistiques', hash: '#/gestion/statistiques', each: 'tab', has: ['main ul li'] },
    {
      name: 'gestion › statistiques › médailles',
      hash: '#/gestion/statistiques',
      has: ['main ul li', 'main h2'],
      setup: async (page) => {
        await page.getByRole('tab', { name: L['stats.tab.medailles'], exact: true }).click()
        await settle(page)
      },
      shot: { env: 'SHOT_MEDAILLES', selector: 'main' },
      expectText: [L['medals.outside.title']],
    },
    {
      name: 'gestion › statistiques › vue moyenne',
      hash: '#/gestion/statistiques',
      has: ['main ul li'],
      setup: async (page) => page.getByLabel(L['stats.view'], { exact: true }).selectOption('moyenne'),
    },
    {
      name: 'gestion › statistiques › vue comparaison',
      hash: '#/gestion/statistiques',
      has: ['main ul li'],
      setup: async (page) => page.getByLabel(L['stats.view'], { exact: true }).selectOption('comparaison'),
    },
    {
      name: 'gestion › statistiques › fiche médecin',
      hash: '#/gestion/statistiques',
      has: ['[role=dialog] li'],
      setup: async (page) => {
        await page.locator('button:visible', { hasText: 'Vandermeersch-Longuet' }).first().click()
        await page.getByRole('dialog').waitFor()
      },
    },
    { name: 'gestion › alertes', hash: '#/gestion/alertes', has: ['main section'] },
    { name: 'gestion › médecins', hash: '#/gestion/medecins', has: ['main ul li'] },
    {
      name: 'gestion › médecins › fiche (tarif horaire)',
      hash: '#/gestion/medecins',
      has: [`main section[aria-labelledby] h3`],
      setup: async (page) => {
        await page.locator('main ul li button').first().click()
        await page.getByRole('heading', { name: L['rates.title'], exact: true }).waitFor()
      },
    },
    { name: 'gestion › réglages', hash: '#/gestion/reglages', has: ['main input'] },
    { name: 'gestion › congés', hash: '#/gestion/conges', has: ['main li'] },
    { name: 'gestion › journal', hash: '#/gestion/journal', has: ['main li, main tr'] },
  ].map((s) => ({ ...s, tabs }))
}

async function runScreen(page, origin, screen, label, failures, L) {
  const measureNow = async (suffix = '') => {
    await settle(page)
    for (const p of await missingContent(page, L, screen)) failures.push(`${label} ${screen.name}${suffix} : contenu absent, ${p}`)
    const problems = await page.evaluate(measure)
    for (const p of problems) failures.push(`${label} ${screen.name}${suffix} : ${p}`)
    for (const text of screen.expectText ?? []) {
      if (!(await page.getByText(text, { exact: false }).first().isVisible().catch(() => false))) {
        failures.push(`${label} ${screen.name}${suffix} : texte attendu absent « ${text} »`)
      }
    }
    // Capture à 390 px en français quand la variable d'environnement est donnée (voir `screen.shot`).
    if (screen.shot && !suffix && label.startsWith('[fr 390px]') && process.env[screen.shot.env]) {
      // Viewport agrandi le temps de la capture : la carte entière tient, sans la barre d'onglets par-dessus.
      const size = page.viewportSize()
      await page.setViewportSize({ width: size.width, height: 1700 })
      await page.waitForTimeout(250)
      await page.locator(screen.shot.selector).first().screenshot({ path: process.env[screen.shot.env] })
      await page.setViewportSize(size)
    }
  }
  await page.goto(`${origin}/${screen.hash}`)
  await page.reload() // repart d'un chargement propre sur la route demandée
  await settle(page)
  if (screen.setup) await screen.setup(page)
  await measureNow()
  if (screen.each === 'tab') {
    const tabList = page.getByRole('tab')
    const n = await tabList.count()
    for (let i = 0; i < n; i++) {
      const tab = tabList.nth(i)
      await tab.click()
      await measureNow(` › onglet « ${(await tab.innerText()).trim()} »`)
    }
  }
}

/** Ouvrir la bulle sur une case près du bas reste au-dessus de la vraie barre d'onglets. */
async function checkBubbleAboveTabBar(page, origin, L, label, failures) {
  const { width } = page.viewportSize()
  // 844 px : iPhone courant ; 600 px : écran court, où la bulle est plus haute que la place disponible.
  for (const height of [844, 600]) {
    await page.setViewportSize({ width, height })
    await checkBubbleAt(page, origin, L, `${label} ${width}×${height}`, failures)
  }
}

async function checkBubbleAt(page, origin, L, label, failures) {
  await page.goto(`${origin}/#/planning`)
  await page.reload()
  await settle(page)
  await page.getByRole('button', { name: L['planning.edit'], exact: true }).click()
  await settle(page)
  const cell = page.locator('button.planning-post').last()
  // La barre des médecins mis en avant (le chef connecté l'est d'office) cacherait la case : on la ferme.
  await page.getByRole('button', { name: L['planning.clearHighlights'], exact: true }).click()
  // La case la plus basse du mois, remontée juste au-dessus de la barre d'onglets : c'est là que la
  // bulle risque de passer dessous.
  await cell.scrollIntoViewIfNeeded()
  const floor = await page.getByRole('navigation', { name: L['nav.label'] }).evaluate((el) => el.getBoundingClientRect().top)
  const bottom = await cell.evaluate((el) => el.getBoundingClientRect().bottom)
  await page.evaluate((dy) => document.querySelector('[data-app-scroll]').scrollBy(0, dy), bottom - (floor - 4))
  await cell.click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor()
  await page.waitForTimeout(200)
  const r = await dialog.evaluate((el) => {
    const b = el.getBoundingClientRect()
    return { top: b.top, bottom: b.bottom, left: b.left, right: b.right }
  })
  const nav = await page.getByRole('navigation', { name: L['nav.label'] }).evaluate((el) => el.getBoundingClientRect().top)
  const clientWidth = await page.evaluate(() => document.documentElement.clientWidth)
  if (r.bottom > nav + 0.5) failures.push(`${label} bulle : bas ${r.bottom.toFixed(1)} sous le haut de la barre d'onglets ${nav.toFixed(1)}`)
  if (r.top < -0.5) failures.push(`${label} bulle : haut ${r.top.toFixed(1)} hors de l'écran`)
  if (r.left < -0.5 || r.right > clientWidth + 0.5) failures.push(`${label} bulle : bord horizontal ${r.left.toFixed(1)}–${r.right.toFixed(1)} hors de ${clientWidth}`)
  console.log(`  ${label} bulle près du bas : ${r.top.toFixed(0)}–${r.bottom.toFixed(0)} px, barre d'onglets à ${nav.toFixed(0)} px`)
}

/**
 * Échanger / Céder : toucher son propre poste du dernier jour du mois ouvre tout de suite la bulle, entièrement
 * dans l'écran, au-dessus de la barre d'onglets (et de la barre des médecins mis en avant), sans couvrir la case,
 * qui reste visible.
 */
async function checkExchangeBubble(page, origin, L, label, failures, shot) {
  const size = page.viewportSize()
  const tag = `${label} ${size.width}×${size.height} bulle Échanger`
  await page.goto(`${origin}/#/planning`)
  await page.reload()
  await settle(page)
  const cells = page.locator('button.planning-post')
  const cell = cells.nth((await cells.count()) - 5) // dernier jour, 1re colonne : à l'utilisateur connecté
  await cell.scrollIntoViewIfNeeded()
  await page.evaluate(() => {
    const sc = document.querySelector('[data-app-scroll]')
    sc.scrollTop = sc.scrollHeight
  })
  await cell.click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor()
  await page.waitForTimeout(300)
  const m = await page.evaluate(() => {
    const rect = (el) => el.getBoundingClientRect().toJSON()
    const bubble = rect(document.querySelector('[role=dialog]'))
    const nav = document.querySelector('[data-app-nav]')
    const floating = [...document.querySelectorAll('[data-app-floating]')].filter((el) => el.getClientRects().length > 0)
    const floor = Math.min(window.innerHeight, nav ? rect(nav).top : Infinity, ...floating.map((el) => rect(el).top))
    const cells = [...document.querySelectorAll('button.planning-post')]
    return { bubble, cell: rect(cells[cells.length - 5]), floor, width: document.documentElement.clientWidth }
  })
  const { bubble: b, cell: c, floor, width } = m
  if (b.top < -0.5 || b.bottom > floor + 0.5) failures.push(`${tag} : bulle ${b.top.toFixed(1)}–${b.bottom.toFixed(1)} hors de la zone libre 0–${floor.toFixed(1)}`)
  if (b.left < -0.5 || b.right > width + 0.5) failures.push(`${tag} : bulle ${b.left.toFixed(1)}–${b.right.toFixed(1)} hors de la largeur ${width}`)
  if (c.top < -0.5 || c.bottom > floor + 0.5) failures.push(`${tag} : case ${c.top.toFixed(1)}–${c.bottom.toFixed(1)} non visible (zone libre 0–${floor.toFixed(1)})`)
  if (b.left < c.right && c.left < b.right && b.top < c.bottom && c.top < b.bottom) failures.push(`${tag} : la bulle couvre la case`)
  const inner = await dialog.evaluate((el) => {
    const s = el.firstElementChild
    return { scrolls: s.scrollHeight > s.clientHeight + 1 }
  })
  console.log(`  ${tag} : bulle ${b.top.toFixed(0)}–${b.bottom.toFixed(0)}, case ${c.top.toFixed(0)}–${c.bottom.toFixed(0)}, zone libre jusqu'à ${floor.toFixed(0)} px${inner.scrolls ? ' (défile en interne)' : ''}`)
  if (shot) await page.screenshot({ path: shot })
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
}

/** La bulle ne couvre jamais la case touchée (première colonne et colonne X, haut et bas du mois). */
async function checkBubbleClearsCell(page, origin, L, label, failures) {
  await page.goto(`${origin}/#/planning`)
  await page.reload()
  await settle(page)
  await page.getByRole('button', { name: L['planning.edit'], exact: true }).click()
  await settle(page)
  await page.getByRole('button', { name: L['planning.clearHighlights'], exact: true }).click()
  const cells = page.locator('button.planning-post')
  const count = await cells.count()
  // Chaque jour compte 5 cases dans l'ordre J1, J2, X, N1, N2.
  for (const [name, index] of [['1re colonne, haut', 15], ['colonne X, haut', 17], ['1re colonne, bas', count - 5], ['colonne X, bas', count - 3]]) {
    const cell = cells.nth(index)
    await cell.scrollIntoViewIfNeeded()
    await cell.click()
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    await page.waitForTimeout(200)
    const [bubble, anchor] = [await dialog.evaluate((el) => el.getBoundingClientRect().toJSON()), await cell.evaluate((el) => el.getBoundingClientRect().toJSON())]
    const overlap = bubble.left < anchor.right && anchor.left < bubble.right && bubble.top < anchor.bottom && anchor.top < bubble.bottom
    if (overlap) failures.push(`${label} bulle (${name}) couvre la case : bulle ${bubble.left.toFixed(0)}-${bubble.right.toFixed(0)} x ${bubble.top.toFixed(0)}-${bubble.bottom.toFixed(0)}, case ${anchor.left.toFixed(0)}-${anchor.right.toFixed(0)} x ${anchor.top.toFixed(0)}-${anchor.bottom.toFixed(0)}`)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
  }
}


/**
 * Le bas du planning n'est jamais caché : au bout du défilement, la dernière ligne du mois reste au moins 16 px
 * au-dessus de l'élément flottant le plus haut (barre des médecins mis en avant, bouton « Échanger » ou barre
 * d'onglets), et la barre d'onglets n'a pas bougé d'un pixel. Mois de 28 et de 31 jours, avec et sans médecin mis en avant.
 */
async function checkPlanningBottom(page, origin, L, label, failures, shot) {
  const size = page.viewportSize()
  const navSel = page.getByRole('navigation', { name: L['nav.label'] })
  // 2026-02 : 28 jours ; 2026-12 (mois courant) : 31 jours.
  for (const [monthName, steps] of [['février', 2], ['décembre', 0]]) {
    for (const highlighted of [false, true]) {
      await page.goto(`${origin}/#/planning`)
      await page.reload()
      await settle(page)
      // Février = mois courant + 2 : deux balayages « mois suivant » (les mois se changent par les flèches).
      for (let i = 0; i < steps; i++) await page.getByRole('button', { name: L['planning.nextMonth'] }).first().click()
      await settle(page)
      const cells = page.locator('button.planning-post')
      if (highlighted) {
        // Le chef connecté est mis en avant d'office ; on en ajoute d'autres pour une barre sur plusieurs lignes.
        for (const i of [0, 1, 2, 3, 6, 7, 8]) await cells.nth(i).click()
        await settle(page)
      } else {
        const clear = page.getByRole('button', { name: L['planning.clearHighlights'], exact: true })
        if (await clear.count()) await clear.click()
        await settle(page)
      }
      const tag = `${label} ${size.width}×${size.height} planning ${monthName}${highlighted ? ' mis en avant' : ''}`
      const navBefore = await navSel.evaluate((el) => el.getBoundingClientRect().toJSON())
      await page.evaluate(() => {
        const sc = document.querySelector('[data-app-scroll]')
        sc.scrollTop = sc.scrollHeight
      })
      await page.waitForTimeout(200)
      const navAfter = await navSel.evaluate((el) => el.getBoundingClientRect().toJSON())
      if (['top', 'bottom', 'left', 'right', 'height'].some((k) => Math.abs(navBefore[k] - navAfter[k]) > 0.01)) {
        failures.push(`${tag} : la barre d'onglets a bougé (${navBefore.top} -> ${navAfter.top})`)
      }
      const m = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('button.planning-post')]
        const last = rows[rows.length - 1]
        const lastBottom = Math.max(...rows.slice(-5).map((el) => el.getBoundingClientRect().bottom))
        const tops = [...document.querySelectorAll('[data-app-nav], section.fixed, .fixed.z-20')]
          .filter((el) => el.getClientRects().length > 0)
          .map((el) => el.getBoundingClientRect().top)
        return { lastBottom, top: Math.min(...tops), count: rows.length, docScroll: window.scrollY, sc: document.querySelector('[data-app-scroll]').scrollTop, last: !!last }
      })
      const gap = m.top - m.lastBottom
      if (m.docScroll !== 0) failures.push(`${tag} : le document a défilé (${m.docScroll})`)
      if (gap < 16) failures.push(`${tag} : dernière ligne à ${gap.toFixed(1)} px sous le premier élément flottant (16 px requis)`)
      console.log(`  ${tag} : marge ${gap.toFixed(0)} px`)
      if (shot && monthName === 'février' && highlighted) await page.screenshot({ path: shot })
    }
  }
}

/** Les sous-onglets d'Échanges, « Historique » compris, sont tous visibles sans défiler. */
async function checkExchangeTabsVisible(page, origin, label, failures) {
  await page.goto(`${origin}/#/echanges`)
  await page.reload()
  await settle(page)
  const width = await page.evaluate(() => document.documentElement.clientWidth)
  const boxes = await page.getByRole('tab').evaluateAll((els) =>
    els.map((el) => {
      const b = el.getBoundingClientRect()
      return { text: el.textContent.trim(), left: b.left, right: b.right }
    }),
  )
  if (boxes.length < 4) failures.push(`${label} échanges : ${boxes.length} sous-onglets seulement (Historique manquant ?)`)
  for (const b of boxes) {
    if (b.left < -0.5 || b.right > width + 0.5) failures.push(`${label} échanges : sous-onglet « ${b.text} » hors écran (${b.left.toFixed(0)}–${b.right.toFixed(0)} sur ${width})`)
  }
}

const preview = await startPreview()
const browser = await chromium.launch()
const failures = []
try {
  for (const [lang, L] of Object.entries(LANGS)) {
    for (const size of WIDTHS) {
      const label = `[${lang} ${size.width}px]`
      const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, serviceWorkers: 'block' })
      await context.clock.setFixedTime(new Date(TODAY))
      await context.addInitScript(
        ([key, value, langue]) => {
          localStorage.setItem(key, value)
          localStorage.setItem('langue', langue)
        },
        [storageKey, JSON.stringify(session), lang],
      )
      await interceptSupabase(context)
      const page = await context.newPage()
      page.on('pageerror', (e) => failures.push(`${label} erreur de page : ${e.message}`))
      console.log(`${label}`)
      for (const screen of screens(L)) {
        try {
          await runScreen(page, preview.origin, screen, label, failures, L)
        } catch (e) {
          failures.push(`${label} ${screen.name} : ${String(e.message).split('\n')[0]}`)
        }
      }
      try {
        await checkExchangeTabsVisible(page, preview.origin, label, failures)
        await checkPlanningBottom(page, preview.origin, L, label, failures, lang === 'fr' && size.width === 390 ? process.env.SHOT : undefined)
        await checkBubbleClearsCell(page, preview.origin, L, label, failures)
        await checkExchangeBubble(page, preview.origin, L, label, failures, lang === 'fr' && size.width === 390 ? process.env.SHOT_BULLE : undefined)
        if (size.width === 390) await checkBubbleAboveTabBar(page, preview.origin, L, label, failures)
      } catch (e) {
        failures.push(`${label} contrôles ciblés : ${String(e.message).split('\n')[0]}`)
      }
      await context.close()
    }
  }
  // Écran de connexion : hors session, à 320 px.
  for (const lang of Object.keys(LANGS)) {
    const label = `[${lang} 320px, hors session]`
    const context = await browser.newContext({ viewport: WIDTHS[0], deviceScaleFactor: 1, serviceWorkers: 'block' })
    await context.addInitScript((langue) => localStorage.setItem('langue', langue), lang)
    await interceptSupabase(context)
    const page = await context.newPage()
    page.on('pageerror', (e) => failures.push(`${label} erreur de page : ${e.message}`))
    console.log(label)
    try {
      await runScreen(page, preview.origin, { name: 'connexion', hash: '#/connexion', has: ['form input', 'form button'] }, label, failures, LANGS[lang])
      
    } catch (e) {
      failures.push(`${label} connexion : ${String(e.message).split('\n')[0]}`)
    }
    await context.close()
  }
} finally {
  await browser.close()
  preview.stop()
}

if (failures.length > 0) {
  console.error(`\n${failures.length} problème(s) de largeur :`)
  for (const f of failures) console.error(`  - ${f}`)
  process.exit(1)
}
console.log('\nAucun débordement.')
