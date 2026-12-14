import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "vitest";
import { asService, asUser, closeDb, createDoctor, resetDb } from "./helpers";

interface Doc {
  doctorId: string;
  userId: string;
}

let admin: Doc;
let A: Doc;
let B: Doc;
let C: Doc;
let D: Doc;
let E: Doc;

beforeAll(resetDb);
afterAll(closeDb);

async function doc(name: string, role?: "admin1"): Promise<Doc> {
  const d = await createDoctor({ name, role });
  return { doctorId: d.doctorId, userId: d.userId! };
}

beforeEach(async () => {
  await resetDb();
  admin = await doc("Admin", "admin1");
  A = await doc("Aubry");
  B = await doc("Bernard");
  C = await doc("Claes");
  D = await doc("Dubois");
  E = await doc("Evrard");
});

/** Pose un poste (service) et laisse le mois dans le statut donné (publie par défaut). */
async function post(
  date: string,
  p: string,
  doctorId: string,
  status: "preparation" | "publie" | "cloture" = "publie",
): Promise<string> {
  return asService(async (c) => {
    const r = await c.query(
      "insert into assignments (date, post, doctor_id) values ($1, $2, $3) returning id",
      [date, p, doctorId],
    );
    await c.query(
      `update months set status = $1
       where year = extract(year from $2::date) and month = extract(month from $2::date)`,
      [status, date],
    );
    return r.rows[0].id as string;
  });
}

async function holder(assignmentId: string): Promise<string | null> {
  const r = await asService((c) =>
    c.query("select doctor_id from assignments where id = $1", [assignmentId]),
  );
  return r.rows[0].doctor_id as string | null;
}

async function requestStatus(id: string): Promise<string> {
  const r = await asService((c) =>
    c.query("select status from exchange_requests where id = $1", [id]),
  );
  return r.rows[0].status as string;
}

async function notifs(
  doctorId: string,
): Promise<{ kind: string; message: string }[]> {
  const r = await asService((c) =>
    c.query(
      "select kind, message from notifications where doctor_id = $1 and kind like 'echange_%' order by created_at",
      [doctorId],
    ),
  );
  return r.rows as { kind: string; message: string }[];
}

function create(
  who: Doc,
  assignmentId: string,
  kind: "echange" | "cession",
  mode: "cible" | "cantonade",
  targetDoctorId: string | null = null,
  targetAssignmentId: string | null = null,
): Promise<string> {
  return asUser(who.userId, (c) =>
    c.query("select create_exchange_request($1, $2, $3, $4, $5) as id", [
      assignmentId,
      kind,
      mode,
      targetDoctorId,
      targetAssignmentId,
    ]),
  ).then((r) => r.rows[0].id as string);
}

function call(who: Doc, sql: string, params: unknown[]): Promise<unknown> {
  return asUser(who.userId, (c) => c.query(sql, params));
}

describe("échanges ciblés", () => {
  test("échange ciblé : B accepte, titulaires inversés, conclue, A et B notifiés", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    const tue = await post("2027-01-19", "J2", B.doctorId);
    const id = await create(A, sat, "echange", "cible", B.doctorId, tue);
    expect(await requestStatus(id)).toBe("ouverte");
    expect((await notifs(B.doctorId)).map((n) => n.kind)).toEqual([
      "echange_demande",
    ]);

    await call(B, "select respond_exchange_request($1, true)", [id]);

    expect(await holder(sat)).toBe(B.doctorId);
    expect(await holder(tue)).toBe(A.doctorId);
    expect(await requestStatus(id)).toBe("conclue");
    expect((await notifs(A.doctorId)).map((n) => n.kind)).toContain(
      "echange_conclu",
    );
    expect((await notifs(B.doctorId)).map((n) => n.kind)).toContain(
      "echange_conclu",
    );
    const adm = await notifs(admin.doctorId);
    expect(adm.map((n) => n.kind)).toEqual(["echange_conclu"]);
    expect(adm[0].message).toMatch(/^Échange conclu : /);
  });

  test("cession ciblée refusée : refusee, planning inchangé, A notifié", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    const id = await create(A, sat, "cession", "cible", B.doctorId);
    await call(B, "select respond_exchange_request($1, false)", [id]);
    expect(await requestStatus(id)).toBe("refusee");
    expect(await holder(sat)).toBe(A.doctorId);
    expect((await notifs(A.doctorId)).map((n) => n.kind)).toEqual([
      "echange_refuse",
    ]);
  });

  test("seule la cible peut répondre", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    const id = await create(A, sat, "cession", "cible", B.doctorId);
    await expect(
      call(C, "select respond_exchange_request($1, true)", [id]),
    ).rejects.toThrow(/Seul le médecin sollicité/);
    expect(await holder(sat)).toBe(A.doctorId);
    expect(await requestStatus(id)).toBe("ouverte");
  });

  test("aucun blocage pour conflit : B reprend un jour où il travaille déjà", async () => {
    const j1 = await post("2027-01-16", "J1", A.doctorId);
    await post("2027-01-16", "J2", B.doctorId);
    const id = await create(A, j1, "cession", "cible", B.doctorId);
    await call(B, "select respond_exchange_request($1, true)", [id]);
    expect(await holder(j1)).toBe(B.doctorId);
    expect(await requestStatus(id)).toBe("conclue");
  });
});

describe("cantonade", () => {
  test("échange à la cantonade : C et D offrent, A choisit D", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    const cPost = await post("2027-01-20", "N1", C.doctorId);
    const dPost = await post("2027-01-21", "N2", D.doctorId);
    const id = await create(A, sat, "echange", "cantonade");

    // notifiés : tous les actifs avec login sauf le demandeur
    for (const x of [admin, B, C, D, E]) {
      expect((await notifs(x.doctorId)).map((n) => n.kind)).toEqual([
        "echange_demande",
      ]);
    }
    expect(await notifs(A.doctorId)).toEqual([]);

    const offerC = (
      (await call(C, "select offer_on_request($1, $2) as id", [id, cPost])) as {
        rows: { id: string }[];
      }
    ).rows[0].id;
    const offerD = (
      (await call(D, "select offer_on_request($1, $2) as id", [id, dPost])) as {
        rows: { id: string }[];
      }
    ).rows[0].id;
    expect((await notifs(A.doctorId)).map((n) => n.kind)).toEqual([
      "echange_offre",
      "echange_offre",
    ]);

    await call(A, "select choose_offer($1)", [offerD]);

    expect(await holder(sat)).toBe(D.doctorId);
    expect(await holder(dPost)).toBe(A.doctorId);
    expect(await holder(cPost)).toBe(C.doctorId);
    expect(await requestStatus(id)).toBe("conclue");
    const offers = await asService((c) =>
      c.query("select id, status from exchange_offers where request_id = $1", [
        id,
      ]),
    );
    const byId = Object.fromEntries(offers.rows.map((o) => [o.id, o.status]));
    expect(byId[offerC]).toBe("ecartee");
    expect(byId[offerD]).toBe("retenue");
  });

  test("seul le demandeur choisit une offre", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    const cPost = await post("2027-01-20", "N1", C.doctorId);
    const id = await create(A, sat, "echange", "cantonade");
    const r = (await call(C, "select offer_on_request($1, $2) as id", [
      id,
      cPost,
    ])) as {
      rows: { id: string }[];
    };
    await expect(
      call(B, "select choose_offer($1)", [r.rows[0].id]),
    ).rejects.toThrow(/Seul le demandeur/);
    expect(await holder(sat)).toBe(A.doctorId);
  });

  test("take_cession concurrente : un seul gagne, l’autre reçoit deja_reprise", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    const id = await create(A, sat, "cession", "cantonade");
    const results = await Promise.allSettled([
      call(B, "select take_cession($1)", [id]),
      call(C, "select take_cession($1)", [id]),
    ]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const ko = results.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );
    expect(ok).toHaveLength(1);
    expect(ko).toHaveLength(1);
    expect(String(ko[0].reason.message)).toBe("deja_reprise");
    const h = await holder(sat);
    expect([B.doctorId, C.doctorId]).toContain(h);
    const r = await asService((c) =>
      c.query("select status, taker_id from exchange_requests where id = $1", [
        id,
      ]),
    );
    expect(r.rows[0]).toEqual({ status: "conclue", taker_id: h });
  });

  test("les demandes ouvertes à la cantonade sont lisibles par tous, les ciblées non", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    const sun = await post("2027-01-17", "J1", A.doctorId);
    const open = await create(A, sat, "cession", "cantonade");
    const targeted = await create(A, sun, "cession", "cible", B.doctorId);
    const seen = async (who: Doc) =>
      (
        (await call(
          who,
          "select id from exchange_requests order by id",
          [],
        )) as {
          rows: { id: string }[];
        }
      ).rows.map((r) => r.id);
    expect(await seen(C)).toEqual([open]);
    expect((await seen(B)).sort()).toEqual([open, targeted].sort());
    expect((await seen(A)).sort()).toEqual([open, targeted].sort());
    expect((await seen(admin)).sort()).toEqual([open, targeted].sort());
    // une fois conclue, la demande à la cantonade n'est plus visible des tiers
    await call(B, "select take_cession($1)", [open]);
    expect(await seen(C)).toEqual([]);
    expect(await seen(B)).toHaveLength(2);
  });
});

describe("caducité et gardes", () => {
  test("demande caduque : l’admin réattribue le poste, B accepte → caduque, planning inchangé", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    const tue = await post("2027-01-19", "J2", B.doctorId);
    const id = await create(A, sat, "echange", "cible", B.doctorId, tue);
    await call(admin, "update assignments set doctor_id = $1 where id = $2", [
      E.doctorId,
      sat,
    ]);
    expect(await requestStatus(id)).toBe("caduque");
    await expect(
      call(B, "select respond_exchange_request($1, true)", [id]),
    ).rejects.toThrow(/^caduque$/);
    expect(await holder(sat)).toBe(E.doctorId);
    expect(await holder(tue)).toBe(B.doctorId);
    expect(await requestStatus(id)).toBe("caduque");
  });

  test("une conclusion rend caduques les autres demandes ouvertes sur le même poste", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    const first = await create(A, sat, "cession", "cible", B.doctorId);
    const second = await create(A, sat, "cession", "cantonade");
    await call(B, "select respond_exchange_request($1, true)", [first]);
    expect(await requestStatus(first)).toBe("conclue");
    expect(await requestStatus(second)).toBe("caduque");
    await expect(call(C, "select take_cession($1)", [second])).rejects.toThrow(
      /^caduque$/,
    );
  });

  test("mois clôturé : create_exchange_request refuse", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId, "cloture");
    await expect(create(A, sat, "cession", "cantonade")).rejects.toThrow(
      /pas publié/,
    );
    const n = await asService((c) =>
      c.query("select count(*)::int as n from exchange_requests"),
    );
    expect(n.rows[0].n).toBe(0);
  });

  test("poste passé : refusé", async () => {
    const past = await post("2026-01-16", "J1", A.doctorId);
    await expect(create(A, past, "cession", "cantonade")).rejects.toThrow(
      /déjà passé/,
    );
  });

  test("on ne propose que ses propres postes", async () => {
    const bPost = await post("2027-01-16", "J1", B.doctorId);
    await expect(create(A, bPost, "cession", "cantonade")).rejects.toThrow(
      /ne vous appartient pas/,
    );
  });

  test("échange vers un médecin extérieur refusé", async () => {
    const ext = await createDoctor({ name: "Externe", external: true });
    const sat = await post("2027-01-16", "J1", A.doctorId);
    const extPost = await post("2027-01-19", "J2", ext.doctorId);
    await expect(
      create(A, sat, "cession", "cible", ext.doctorId),
    ).rejects.toThrow(/extérieurs/);
    await expect(
      create(A, sat, "echange", "cible", ext.doctorId, extPost),
    ).rejects.toThrow(/extérieurs/);
  });

  test("aucune écriture directe sur les tables d’échange ni les notifications", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    await expect(
      call(
        A,
        `insert into exchange_requests (kind, mode, requester_id, assignment_id)
         values ('cession', 'cantonade', $1, $2)`,
        [A.doctorId, sat],
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      call(
        A,
        `insert into notifications (doctor_id, kind, message) values ($1, 'x', 'x')`,
        [A.doctorId],
      ),
    ).rejects.toThrow(/permission denied/);
  });

  test("retrait par le demandeur", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    const id = await create(A, sat, "cession", "cantonade");
    await expect(
      call(B, "select withdraw_exchange_request($1)", [id]),
    ).rejects.toThrow(/Seul le demandeur/);
    await call(A, "select withdraw_exchange_request($1)", [id]);
    expect(await requestStatus(id)).toBe("retiree");
    await expect(call(B, "select take_cession($1)", [id])).rejects.toThrow(
      /n’est plus ouverte/,
    );
    expect(await holder(sat)).toBe(A.doctorId);
  });
});

describe("notifications", () => {
  test("chacun lit et marque lues ses seules notifications", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    await create(A, sat, "cession", "cible", B.doctorId);
    const mine = (await call(
      B,
      "select id, doctor_id from notifications where kind like 'echange_%'",
      [],
    )) as {
      rows: { id: string; doctor_id: string }[];
    };
    expect(mine.rows).toHaveLength(1);
    expect(mine.rows[0].doctor_id).toBe(B.doctorId);
    const others = (await call(
      C,
      "select id from notifications where kind like 'echange_%'",
      [],
    )) as {
      rows: unknown[];
    };
    expect(others.rows).toHaveLength(0);

    await call(C, "update notifications set read_at = now()", []);
    await call(B, "update notifications set read_at = now()", []);
    const r = await asService((c) =>
      c.query(
        "select read_at is not null as read from notifications where doctor_id = $1",
        [B.doctorId],
      ),
    );
    expect(r.rows[0].read).toBe(true);
    await expect(
      call(B, `update notifications set message = 'x'`, []),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("admin", () => {
  test("annulation admin : rétablit les titulaires d’avant", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    const tue = await post("2027-01-19", "J2", B.doctorId);
    const id = await create(A, sat, "echange", "cible", B.doctorId, tue);
    await call(B, "select respond_exchange_request($1, true)", [id]);
    await expect(
      call(A, "select admin_cancel_exchange($1)", [id]),
    ).rejects.toThrow(/Réservé aux admins/);
    await call(admin, "select admin_cancel_exchange($1)", [id]);
    expect(await holder(sat)).toBe(A.doctorId);
    expect(await holder(tue)).toBe(B.doctorId);
    expect(await requestStatus(id)).toBe("annulee");
    expect((await notifs(A.doctorId)).map((n) => n.kind)).toContain(
      "echange_annule",
    );
    expect((await notifs(B.doctorId)).map((n) => n.kind)).toContain(
      "echange_annule",
    );
  });

  test("annulation admin refusée si un poste a changé depuis", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    const id = await create(A, sat, "cession", "cible", B.doctorId);
    await call(B, "select respond_exchange_request($1, true)", [id]);
    await call(admin, "update assignments set doctor_id = $1 where id = $2", [
      E.doctorId,
      sat,
    ]);
    await expect(
      call(admin, "select admin_cancel_exchange($1)", [id]),
    ).rejects.toThrow(/^modifie_depuis$/);
    expect(await holder(sat)).toBe(E.doctorId);
    expect(await requestStatus(id)).toBe("conclue");
  });

  test("journal : la conclusion produit des lignes audit_log sur assignments", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    const tue = await post("2027-01-19", "J2", B.doctorId);
    const id = await create(A, sat, "echange", "cible", B.doctorId, tue);
    await call(B, "select respond_exchange_request($1, true)", [id]);
    const log = await asService((c) =>
      c.query(
        `select row_id, actor, before ->> 'doctor_id' as b, after ->> 'doctor_id' as a
         from audit_log where table_name = 'assignments' and action = 'UPDATE' order by row_id`,
      ),
    );
    const byRow = Object.fromEntries(log.rows.map((r) => [r.row_id, r]));
    expect(byRow[sat]).toMatchObject({
      actor: B.userId,
      b: A.doctorId,
      a: B.doctorId,
    });
    expect(byRow[tue]).toMatchObject({
      actor: B.userId,
      b: B.doctorId,
      a: A.doctorId,
    });
  });

  test("month_has_concluded_exchanges", async () => {
    const sat = await post("2027-01-16", "J1", A.doctorId);
    const q = (who: Doc) =>
      call(who, "select month_has_concluded_exchanges(2027, 1) as v", []).then(
        (r) => (r as { rows: { v: boolean }[] }).rows[0].v,
      );
    expect(await q(admin)).toBe(false);
    const id = await create(A, sat, "cession", "cible", B.doctorId);
    expect(await q(admin)).toBe(false);
    await call(B, "select respond_exchange_request($1, true)", [id]);
    expect(await q(admin)).toBe(true);
    await expect(q(A)).rejects.toThrow(/Réservé aux admins/);
    const other = await call(
      admin,
      "select month_has_concluded_exchanges(2027, 2) as v",
      [],
    );
    expect((other as { rows: { v: boolean }[] }).rows[0].v).toBe(false);
  });
});
