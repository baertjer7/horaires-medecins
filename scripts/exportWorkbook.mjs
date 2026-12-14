// src/lib/exportWorkbook.ts
import ExcelJS from "exceljs";

// src/domain/alerts.ts
var MESSAGES = {
  double_jour: "Deux postes de jour le m\xEAme jour",
  double_nuit: "Deux postes de nuit la m\xEAme nuit",
  nuit_puis_jour: "Nuit suivie d'un poste de jour le lendemain",
  pendant_conge: "Poste pendant un cong\xE9 valid\xE9",
  desiderata: "Poste sur un desiderata"
};

// src/domain/audit.ts
var ROLE_WORDS = { utilisateur: "utilisateur", admin1: "admin 1", admin2: "admin 2" };
var STATUS_WORDS = {
  preparation: "pr\xE9paration",
  publie: "publi\xE9",
  cloture: "cl\xF4tur\xE9",
  ouverte: "ouverte",
  verrouillee: "verrouill\xE9e",
  conclue: "conclue",
  refusee: "refus\xE9e",
  retiree: "retir\xE9e",
  caduque: "caduque",
  annulee: "annul\xE9e",
  en_attente: "en attente",
  valide: "valid\xE9",
  refuse: "refus\xE9",
  annule: "annul\xE9",
  proposee: "propos\xE9e",
  retenue: "retenue",
  ecartee: "\xE9cart\xE9e"
};
var TABLE_LABELS = {
  assignments: "Poste",
  doctors: "M\xE9decin",
  months: "Mois",
  settings: "R\xE9glage",
  exchange_requests: "\xC9change",
  exchange_offers: "Offre d\u2019\xE9change",
  campaigns: "Campagne",
  leave_requests: "Cong\xE9",
  desiderata: "Desiderata",
  school_holidays: "Vacances scolaires",
  alert_dismissals: "Alerte"
};
var SETTING_LABELS = {
  post_hours: "dur\xE9es des postes",
  coefficients: "coefficients de p\xE9nibilit\xE9",
  holiday_overrides: "jours f\xE9ri\xE9s",
  thresholds: "seuils d\u2019alerte"
};
var DOCTOR_FIELDS = {
  display_name: "nom complet",
  short_name: "nom",
  color: "couleur",
  email: "e-mail",
  role: "r\xF4le",
  is_external: "ext\xE9rieur",
  fixed_days: "jours fixes",
  start_date: "arriv\xE9e",
  end_date: "d\xE9part",
  user_id: "acc\xE8s"
};
var pad = (n) => String(n).padStart(2, "0");
function shortDate(iso) {
  return typeof iso === "string" && iso.length >= 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "?";
}
var word = (v) => STATUS_WORDS[String(v)] ?? String(v);
function fieldValue(field, v) {
  if (v === null || v === void 0 || v === "") return "\u2014";
  if (field === "role") return ROLE_WORDS[String(v)] ?? String(v);
  if (typeof v === "boolean") return v ? "oui" : "non";
  return String(v);
}
function changedFields(before, after, labels) {
  return Object.keys(labels).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
}
function describeAudit(e, ctx) {
  const name = (id) => typeof id === "string" ? ctx.doctorsById.get(id)?.shortName ?? "m\xE9decin inconnu" : "\u2014";
  const row = e.after ?? e.before ?? {};
  const before = e.before ?? {};
  const after = e.after ?? {};
  switch (e.tableName) {
    case "assignments": {
      const from = before.doctor_id == null ? "\u2014" : name(before.doctor_id);
      const to = after.doctor_id == null ? "\u2014" : name(after.doctor_id);
      return `Poste ${shortDate(row.date)} ${String(row.post)} : ${from} \u2192 ${to}`;
    }
    case "doctors": {
      const who = String(row.short_name ?? "");
      if (e.action === "INSERT") return `M\xE9decin ajout\xE9 : ${who}`;
      if (e.action === "DELETE") return `M\xE9decin supprim\xE9 : ${who}`;
      const fields = changedFields(before, after, DOCTOR_FIELDS).filter((f) => f !== "user_id");
      const parts = fields.map((f) => `${DOCTOR_FIELDS[f]} ${fieldValue(f, before[f])} \u2192 ${fieldValue(f, after[f])}`);
      if (JSON.stringify(before.user_id) !== JSON.stringify(after.user_id)) {
        parts.push(after.user_id ? "acc\xE8s cr\xE9\xE9" : "acc\xE8s supprim\xE9");
      }
      return `M\xE9decin ${who}${parts.length ? ` : ${parts.join(", ")}` : " modifi\xE9"}`;
    }
    case "months": {
      const label = `${pad(Number(row.month))}/${String(row.year)}`;
      if (e.action === "INSERT") return `Mois ${label} cr\xE9\xE9 (${word(after.status)})`;
      if (before.status !== after.status) return `Mois ${label} : ${word(before.status)} \u2192 ${word(after.status)}`;
      if (before.corrected_after_close !== after.corrected_after_close) return `Mois ${label} : corrig\xE9 apr\xE8s cl\xF4ture`;
      return `Mois ${label} modifi\xE9`;
    }
    case "settings": {
      const label = SETTING_LABELS[String(row.key)] ?? String(row.key);
      return `R\xE9glage modifi\xE9 : ${label}`;
    }
    case "exchange_requests": {
      const kind = row.kind === "cession" ? "Cession" : "\xC9change";
      const post = `${row.requester_id ? name(row.requester_id) : ""}`;
      if (e.action === "INSERT") return `${kind} demand\xE9(e) par ${post}`;
      if (before.status !== after.status) {
        const taker = after.status === "conclue" && after.taker_id ? ` (repris par ${name(after.taker_id)})` : "";
        return `${kind} de ${post} : ${word(before.status)} \u2192 ${word(after.status)}${taker}`;
      }
      return `${kind} de ${post} modifi\xE9(e)`;
    }
    case "exchange_offers": {
      const who = name(row.offerer_id);
      if (e.action === "INSERT") return `Offre de ${who} sur une cession`;
      if (before.status !== after.status) return `Offre de ${who} : ${word(before.status)} \u2192 ${word(after.status)}`;
      return `Offre de ${who} modifi\xE9e`;
    }
    case "campaigns": {
      const kind = row.kind === "desiderata" ? "desiderata" : "cong\xE9s";
      const range = `${String(row.first_month).slice(5, 7)}/${String(row.first_month).slice(0, 4)} \u2192 ${String(row.last_month).slice(5, 7)}/${String(row.last_month).slice(0, 4)}`;
      if (e.action === "INSERT") return `Campagne ${kind} ouverte (${range})`;
      if (before.status !== after.status) return `Campagne ${kind} (${range}) : ${word(before.status)} \u2192 ${word(after.status)}`;
      return `Campagne ${kind} (${range}) modifi\xE9e`;
    }
    case "leave_requests": {
      const range = `${shortDate(row.start_date)}\u2013${shortDate(row.end_date)}`;
      const who = name(row.doctor_id);
      if (e.action === "INSERT") return `Cong\xE9 ${who} ${range} : demand\xE9`;
      if (before.status !== after.status) return `Cong\xE9 ${who} ${range} : ${word(before.status)} \u2192 ${word(after.status)}`;
      return `Cong\xE9 ${who} ${range} modifi\xE9`;
    }
    case "desiderata": {
      const what = `${name(row.doctor_id)} ${shortDate(row.date)} ${String(row.part)}`;
      if (e.action === "DELETE") return `Desiderata retir\xE9 : ${what}`;
      return `Desiderata ajout\xE9 : ${what}`;
    }
    case "school_holidays": {
      const label = String(row.label ?? "");
      if (e.action === "INSERT") return `Vacances scolaires ajout\xE9es : ${label}`;
      if (e.action === "DELETE") return `Vacances scolaires supprim\xE9es : ${label}`;
      return `Vacances scolaires modifi\xE9es : ${label}`;
    }
    case "alert_dismissals": {
      const what = `${name(row.doctor_id)} ${shortDate(row.date)}`;
      const comment = row.comment ? ` (${String(row.comment)})` : "";
      if (e.action === "DELETE") return `Alerte r\xE9tablie : ${what}`;
      return `Alerte retir\xE9e : ${what}${comment}`;
    }
    default:
      return `${TABLE_LABELS[e.tableName] ?? e.tableName} : ${e.action}`;
  }
}

// src/lib/exportWorkbook.ts
var SHEET_NAMES = [
  "Planning",
  "Cong\xE9s",
  "Desiderata",
  "\xC9changes",
  "M\xE9decins",
  "Journal",
  "Campagnes",
  "Offres d\u2019\xE9change",
  "R\xE9glages",
  "Vacances scolaires",
  "Alertes retir\xE9es"
];
var ROLES = { utilisateur: "utilisateur", admin1: "admin 1", admin2: "admin 2" };
var MONTH_STATUS = { preparation: "pr\xE9paration", publie: "publi\xE9", cloture: "cl\xF4tur\xE9" };
var LEAVE_STATUS = {
  en_attente: "en attente",
  valide: "valid\xE9",
  refuse: "refus\xE9",
  annule: "annul\xE9"
};
var EXCHANGE_STATUS = {
  ouverte: "ouverte",
  conclue: "conclue",
  refusee: "refus\xE9e",
  retiree: "retir\xE9e",
  caduque: "caduque",
  annulee: "annul\xE9e"
};
var CAMPAIGN_KIND = { conges: "cong\xE9s", desiderata: "desiderata" };
var CAMPAIGN_STATUS = { ouverte: "ouverte", verrouillee: "verrouill\xE9e" };
var OFFER_STATUS = {
  proposee: "propos\xE9e",
  retenue: "retenue",
  ecartee: "\xE9cart\xE9e",
  retiree: "retir\xE9e"
};
var ACTIONS = { INSERT: "ajout", UPDATE: "modification", DELETE: "suppression" };
var yesNo = (b) => b ? "oui" : "non";
var day = (iso) => iso ? iso.slice(0, 10) : "";
var stamp = (iso) => iso ? iso.slice(0, 19).replace("T", " ") : "";
function addSheet(wb, name, header, rows, widths) {
  const ws = wb.addWorksheet(name);
  ws.columns = header.map((h, i) => ({ header: h, width: widths[i] ?? 16 }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  for (const r of rows) ws.addRow(r);
}
async function buildWorkbook(data) {
  const names = new Map(data.doctors.map((d) => [d.id, d.short_name]));
  const byUser = new Map(data.doctors.filter((d) => d.user_id).map((d) => [d.user_id, d]));
  const name = (id) => id ? names.get(id) ?? "inconnu" : "";
  const posts = new Map(data.assignments.map((a) => [a.id, a]));
  const postLabel = (id) => {
    const a = id ? posts.get(id) : void 0;
    return a ? `${a.date} ${a.post}` : "";
  };
  const monthStatus = new Map(data.months.map((m) => [`${m.year}-${String(m.month).padStart(2, "0")}`, m.status]));
  const wb = new ExcelJS.Workbook();
  const assigned = data.assignments.filter((a) => a.doctor_id).sort((a, b) => a.date === b.date ? a.post.localeCompare(b.post) : a.date.localeCompare(b.date));
  addSheet(
    wb,
    "Planning",
    ["Date", "Poste", "M\xE9decin", "Statut du mois"],
    assigned.map((a) => {
      const status = monthStatus.get(a.date.slice(0, 7)) ?? "preparation";
      return [a.date, a.post, name(a.doctor_id), MONTH_STATUS[status] ?? status];
    }),
    [12, 8, 20, 16]
  );
  addSheet(
    wb,
    "Cong\xE9s",
    ["M\xE9decin", "D\xE9but", "Fin", "Statut", "Commentaire"],
    data.leaveRequests.map((l) => [
      name(l.doctor_id),
      l.start_date,
      l.end_date,
      LEAVE_STATUS[l.status] ?? l.status,
      l.admin_comment ?? ""
    ]),
    [20, 12, 12, 12, 40]
  );
  addSheet(
    wb,
    "Desiderata",
    ["M\xE9decin", "Date", "Partie"],
    data.desiderata.map((d) => [name(d.doctor_id), d.date, d.part]),
    [20, 12, 10]
  );
  addSheet(
    wb,
    "\xC9changes",
    ["Type", "Mode", "Demandeur", "Poste du demandeur", "M\xE9decin vis\xE9", "Poste demand\xE9", "Repris par", "Poste donn\xE9 en retour", "Statut", "Cr\xE9\xE9e", "Conclue"],
    data.exchangeRequests.map((x) => [
      x.kind === "cession" ? "cession" : "\xE9change",
      x.mode === "cantonade" ? "\xE0 la cantonade" : "cibl\xE9",
      name(x.requester_id),
      postLabel(x.assignment_id),
      name(x.target_doctor_id),
      postLabel(x.target_assignment_id),
      name(x.taker_id),
      postLabel(x.taken_assignment_id),
      EXCHANGE_STATUS[x.status] ?? x.status,
      stamp(x.created_at),
      stamp(x.concluded_at)
    ]),
    [10, 14, 18, 18, 18, 18, 18, 20, 12, 20, 20]
  );
  addSheet(
    wb,
    "M\xE9decins",
    ["Nom", "Nom complet", "R\xF4le", "Ext\xE9rieur", "Jours fixes", "Arriv\xE9e", "D\xE9part", "E-mail"],
    [...data.doctors].sort((a, b) => a.short_name.localeCompare(b.short_name, "fr")).map((d) => [
      d.short_name,
      d.display_name,
      ROLES[d.role] ?? d.role,
      yesNo(d.is_external),
      yesNo(d.fixed_days),
      d.start_date,
      day(d.end_date),
      d.email ?? ""
    ]),
    [18, 26, 12, 10, 12, 12, 12, 30]
  );
  const doctorsById = new Map(data.doctors.map((d) => [d.id, { shortName: d.short_name }]));
  addSheet(
    wb,
    "Journal",
    ["Date", "Auteur", "R\xF4le", "Table", "Action", "Description", "Avant", "Apr\xE8s"],
    data.auditLog.map((r) => {
      const author = (r.actor_doctor_id ? data.doctors.find((d) => d.id === r.actor_doctor_id) : void 0) ?? (r.actor ? byUser.get(r.actor) : void 0);
      const entry = {
        id: r.id,
        at: r.at,
        actor: r.actor,
        actorDoctorId: r.actor_doctor_id,
        tableName: r.table_name,
        rowId: r.row_id,
        action: r.action,
        before: r.before,
        after: r.after
      };
      return [
        stamp(r.at),
        author?.short_name ?? (r.actor || r.actor_doctor_id ? "compte supprim\xE9" : "syst\xE8me"),
        author ? ROLES[author.role] ?? author.role : "",
        r.table_name,
        ACTIONS[r.action] ?? r.action,
        describeAudit(entry, { doctorsById }),
        r.before ? JSON.stringify(r.before) : "",
        r.after ? JSON.stringify(r.after) : ""
      ];
    }),
    [20, 16, 12, 18, 14, 60, 40, 40]
  );
  addSheet(
    wb,
    "Campagnes",
    ["Type", "Premier mois", "Dernier mois", "Date limite", "Statut", "Cr\xE9\xE9e"],
    data.campaigns.map((c) => [
      CAMPAIGN_KIND[c.kind] ?? c.kind,
      c.first_month.slice(0, 7),
      c.last_month.slice(0, 7),
      day(c.deadline),
      CAMPAIGN_STATUS[c.status] ?? c.status,
      stamp(c.created_at)
    ]),
    [12, 14, 14, 14, 12, 20]
  );
  const requests = new Map(data.exchangeRequests.map((x) => [x.id, x]));
  addSheet(
    wb,
    "Offres d\u2019\xE9change",
    ["Demandeur", "Poste du demandeur", "Offert par", "Poste offert", "Statut", "Cr\xE9\xE9e"],
    data.exchangeOffers.map((o) => {
      const r = requests.get(o.request_id);
      return [
        name(r?.requester_id ?? null),
        postLabel(r?.assignment_id ?? null),
        name(o.offerer_id),
        postLabel(o.offered_assignment_id),
        OFFER_STATUS[o.status] ?? o.status,
        stamp(o.created_at)
      ];
    }),
    [18, 18, 18, 18, 12, 20]
  );
  addSheet(
    wb,
    "R\xE9glages",
    ["R\xE9glage", "Valeur"],
    data.settings.map((s) => [s.key, JSON.stringify(s.value)]),
    [20, 80]
  );
  addSheet(
    wb,
    "Vacances scolaires",
    ["Nom", "D\xE9but", "Fin"],
    data.schoolHolidays.map((h) => [h.label, h.start_date, h.end_date]),
    [24, 12, 12]
  );
  addSheet(
    wb,
    "Alertes retir\xE9es",
    ["Date", "Alerte", "M\xE9decin", "Commentaire", "Retir\xE9e par", "Le"],
    data.alertDismissals.map((a) => [
      a.date,
      MESSAGES[a.rule] ?? a.rule,
      name(a.doctor_id),
      a.comment ?? "",
      name(a.dismissed_by),
      stamp(a.dismissed_at)
    ]),
    [12, 36, 18, 40, 18, 20]
  );
  const bytes = new Uint8Array(await wb.xlsx.writeBuffer());
  return bytes.slice().buffer;
}
export {
  SHEET_NAMES,
  buildWorkbook
};
