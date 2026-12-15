import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { asService, asUser, closeDb, createDoctor, resetDb } from "./helpers";

interface Doc {
  doctorId: string;
  userId: string;
}

let admin: Doc;
let A: Doc;
let B: Doc;
let C: Doc;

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
});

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

function give(who: Doc, assignmentId: string, to: Doc, hours: number): Promise<string> {
  return asUser(who.userId, (c) =>
    c.query("select create_hour_gift($1, $2, $3) as id", [assignmentId, to.doctorId, hours]),
  ).then((r) => r.rows[0].id as string);
}

function call(who: Doc, sql: string, params: unknown[]): Promise<unknown> {
  return asUser(who.userId, (c) => c.query(sql, params));
}

async function status(id: string): Promise<string> {
  const r = await asService((c) => c.query("select status from hour_gifts where id = $1", [id]));
  return r.rows[0].status as string;
}

async function notifs(doctorId: string): Promise<{ kind: string; message: string }[]> {
  const r = await asService((c) =>
    c.query(
      "select kind, message from notifications where doctor_id = $1 and kind like 'echange_don_%' order by created_at, kind",
      [doctorId],
    ),
  );
  return r.rows as { kind: string; message: string }[];
}

describe("création", () => {
  test("le titulaire du shift crée un don : en attente, receveur notifié", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    const id = await give(A, a, B, 2);
    expect(await status(id)).toBe("en_attente");
    const row = (await asService((c) => c.query("select * from hour_gifts where id = $1", [id]))).rows[0];
    expect(row.giver_id).toBe(A.doctorId);
    expect(row.receiver_id).toBe(B.doctorId);
    expect(String(row.date).length).toBeGreaterThan(0);
    expect(row.post).toBe("J1");
    expect(Number(row.hours)).toBe(2);
    const n = await notifs(B.doctorId);
    expect(n.map((x) => x.kind)).toEqual(["echange_don_demande"]);
    expect(n[0].message).toBe("Aubry vous donne 2 h pour son J1 du 20/01/2027");
  });

  test("demi-heure : message avec virgule", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    await give(A, a, B, 1.5);
    expect((await notifs(B.doctorId))[0].message).toContain("1,5 h");
  });

  test("un autre médecin ne peut pas donner les heures d'un shift qui n'est pas le sien", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    await expect(give(B, a, C, 2)).rejects.toThrow("Ce poste ne vous appartient pas");
    await expect(give(admin, a, C, 2)).rejects.toThrow("Ce poste ne vous appartient pas");
  });

  test("on ne se donne pas des heures ; un médecin extérieur ne peut pas recevoir", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    await expect(give(A, a, A, 2)).rejects.toThrow("à vous-même");
    const ext = await createDoctor({ name: "Externe", external: true });
    await expect(
      call(A, "select create_hour_gift($1, $2, 2)", [a, ext.doctorId]),
    ).rejects.toThrow("médecins extérieurs");
  });

  test("bornes : 0,5 h minimum, pas de 0,5, 13 h maximum, total par shift", async () => {
    const a = await post("2027-01-20", "N1", A.doctorId);
    await expect(give(A, a, B, 0)).rejects.toThrow("Nombre d’heures invalide");
    await expect(give(A, a, B, 0.3)).rejects.toThrow("Nombre d’heures invalide");
    await expect(give(A, a, B, 1.7)).rejects.toThrow("Nombre d’heures invalide");
    await expect(give(A, a, B, -1)).rejects.toThrow("Nombre d’heures invalide");
    await expect(give(A, a, B, 13.5)).rejects.toThrow("Plus que la durée du shift");
    await give(A, a, B, 0.5);
    await give(A, a, C, 13 - 0.5);
    await expect(give(A, a, B, 0.5)).rejects.toThrow("Plus que la durée du shift");
  });

  test("la contrainte de table refuse aussi un pas de 0,5 non respecté", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    await expect(
      asService((c) =>
        c.query(
          "insert into hour_gifts (assignment_id, date, post, giver_id, receiver_id, hours) values ($1, '2027-01-20', 'J1', $2, $3, 1.3)",
          [a, A.doctorId, B.doctorId],
        ),
      ),
    ).rejects.toThrow();
  });

  test("écriture directe interdite", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    await expect(
      call(A, "insert into hour_gifts (assignment_id, date, post, giver_id, receiver_id, hours) values ($1, '2027-01-20', 'J1', $2, $3, 2)", [a, A.doctorId, B.doctorId]),
    ).rejects.toThrow();
  });

  test("mois clôturé ou en préparation : refusé ; shift passé d'un mois publié : accepté", async () => {
    const closed = await post("2027-01-20", "J1", A.doctorId, "cloture");
    await expect(give(A, closed, B, 2)).rejects.toThrow("n’est pas publié");
    const prep = await post("2027-02-20", "J1", A.doctorId, "preparation");
    await expect(give(A, prep, B, 2)).rejects.toThrow("n’est pas publié");
    const past = await post("2020-01-20", "J1", A.doctorId);
    expect(await give(A, past, B, 2)).toBeTruthy();
  });
});

describe("réponse du receveur", () => {
  test("accepte : acceptee, donneur notifié", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    const id = await give(A, a, B, 2);
    await call(B, "select respond_hour_gift($1, true)", [id]);
    expect(await status(id)).toBe("acceptee");
    const n = await notifs(A.doctorId);
    expect(n.map((x) => x.kind)).toEqual(["echange_don_accepte"]);
    expect(n[0].message).toBe("Bernard a accepté votre don de 2 h pour le J1 du 20/01/2027");
  });

  test("refuse : refusee, donneur notifié", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    const id = await give(A, a, B, 2);
    await call(B, "select respond_hour_gift($1, false)", [id]);
    expect(await status(id)).toBe("refusee");
    expect((await notifs(A.doctorId)).map((x) => x.kind)).toEqual(["echange_don_refuse"]);
  });

  test("seul le receveur répond ; une seule fois", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    const id = await give(A, a, B, 2);
    await expect(call(A, "select respond_hour_gift($1, true)", [id])).rejects.toThrow("Seul le receveur");
    await expect(call(C, "select respond_hour_gift($1, true)", [id])).rejects.toThrow("Seul le receveur");
    await expect(call(admin, "select respond_hour_gift($1, true)", [id])).rejects.toThrow("Seul le receveur");
    await call(B, "select respond_hour_gift($1, true)", [id]);
    await expect(call(B, "select respond_hour_gift($1, false)", [id])).rejects.toThrow("plus en attente");
  });

  test("mois clôturé entre-temps : on ne peut plus accepter", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    const id = await give(A, a, B, 2);
    await asService((c) => c.query("update months set status = 'cloture' where year = 2027 and month = 1"));
    await expect(call(B, "select respond_hour_gift($1, true)", [id])).rejects.toThrow("n’est pas publié");
    expect(await status(id)).toBe("en_attente");
  });
});

describe("annulation", () => {
  test("le donneur annule un don en attente ; receveur notifié ; pas un don accepté", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    const id = await give(A, a, B, 2);
    await expect(call(B, "select cancel_hour_gift($1)", [id])).rejects.toThrow("Seul le donneur");
    await call(A, "select cancel_hour_gift($1)", [id]);
    expect(await status(id)).toBe("annulee");
    expect((await notifs(B.doctorId)).map((x) => x.kind)).toEqual(["echange_don_demande", "echange_don_annule"]);

    const id2 = await give(A, a, B, 1);
    await call(B, "select respond_hour_gift($1, true)", [id2]);
    await expect(call(A, "select cancel_hour_gift($1)", [id2])).rejects.toThrow("Seul un admin");
    expect(await status(id2)).toBe("acceptee");
  });

  test("un admin annule un don accepté (même mois clôturé, marqué corrigé) ; les deux sont notifiés", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    const id = await give(A, a, B, 2);
    await call(B, "select respond_hour_gift($1, true)", [id]);
    await asService((c) => c.query("update months set status = 'cloture' where year = 2027 and month = 1"));
    await call(admin, "select cancel_hour_gift($1)", [id]);
    expect(await status(id)).toBe("annulee");
    const m = await asService((c) => c.query("select corrected_after_close from months where year = 2027 and month = 1"));
    expect(m.rows[0].corrected_after_close).toBe(true);
    expect((await notifs(A.doctorId)).map((x) => x.kind)).toContain("echange_don_annule");
    expect((await notifs(B.doctorId)).map((x) => x.kind)).toContain("echange_don_annule");
    await expect(call(admin, "select cancel_hour_gift($1)", [id])).rejects.toThrow("plus actif");
  });

  test("un don accepté reste valable si le shift change de titulaire", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    const id = await give(A, a, B, 2);
    await call(B, "select respond_hour_gift($1, true)", [id]);
    await asService((c) => c.query("update assignments set doctor_id = $2 where id = $1", [a, C.doctorId]));
    expect(await status(id)).toBe("acceptee");
  });
});

describe("visibilité et journal", () => {
  test("donneur, receveur et admin voient le don ; un troisième médecin ne voit rien", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    await give(A, a, B, 2);
    const count = async (u: Doc) =>
      (await asUser(u.userId, (c) => c.query("select count(*)::int as n from hour_gifts"))).rows[0].n as number;
    expect(await count(A)).toBe(1);
    expect(await count(B)).toBe(1);
    expect(await count(admin)).toBe(1);
    expect(await count(C)).toBe(0);
    const anon = await asUser(null, (c) => c.query("select count(*)::int as n from hour_gifts")).catch(() => null);
    expect(anon).toBeNull();
  });

  test("le journal retient création et décision", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    const id = await give(A, a, B, 2);
    await call(B, "select respond_hour_gift($1, true)", [id]);
    const r = await asService((c) =>
      c.query("select action from audit_log where table_name = 'hour_gifts' and row_id = $1 order by id", [id]),
    );
    expect(r.rows.map((x) => x.action)).toEqual(["INSERT", "UPDATE"]);
  });
});

describe("suppression d'un médecin", () => {
  test("avoir reçu un don compte comme historique", async () => {
    const a = await post("2027-01-20", "J1", A.doctorId);
    await give(A, a, C, 2);
    await expect(
      asUser(admin.userId, (c) => c.query("select public.delete_doctor($1)", [C.doctorId])),
    ).rejects.toThrow(/historique/);
  });
});
