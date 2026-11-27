const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { DatabaseSync } = require("node:sqlite");

const site = "https://betoengmece.github.io";
const adminCode = "a".repeat(40);
const teamCode = "b".repeat(40);
const schedule = {
  people: [{ id: "ana", name: "ANA" }, { id: "beto", name: "BETO" }],
  assignments: { "2027-01-01": { "24x72": ["ana"], "12x36": [], Comercial: [] } },
  monthlyShifts: {}, fixedAssignments: {}, legacyImports: [],
};
const vacation = {
  action: "vacation-save", id: "vacation-one", personId: "beto",
  start: "2027-01-04", end: "2027-01-13", vacationYear: 2027, vacationPeriod: 1,
};

async function setup(t, openVacationManagement = false, sendPassword) {
  const { default: worker } = await import("../cloudflare/worker.mjs");
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  sqlite.exec(fs.readFileSync(require.resolve("../cloudflare/migrations/0001_state.sql"), "utf8"));
  const env = {
    SITE_ORIGIN: site, SCHEDULE_SEND_PASSWORD: sendPassword, OPEN_VACATION_MANAGEMENT: String(openVacationManagement), ADMIN_ACCESS_CODE: adminCode, TEAM_ACCESS_CODES: JSON.stringify({ beto: teamCode }),
    DB: { prepare(sql) {
      const query = sqlite.prepare(sql);
      function statement(...values) {
        return {
          bind: statement,
          first: async () => query.get(...values) || null,
          run: async () => ({ meta: { changes: query.run(...values).changes } }),
        };
      }
      return statement();
    } },
  };
  return async (action, body, token = adminCode, origin = site) => {
    const request = new Request(`https://worker.test/?action=${action}`, {
      method: body ? "POST" : "GET",
      body: body && JSON.stringify(body),
      headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    const response = await worker.fetch(request, env);
    return { status: response.status, ...await response.json() };
  };
}

function seed(call) {
  return call("", { action: "import", version: 72, state: { ...schedule, restrictions: [], holidays: [] } });
}

test("D1 protects the full schedule and imports the backup only once", async (t) => {
  const call = await setup(t);
  assert.equal((await call("load", null, "")).status, 401);
  assert.equal((await call("load", null, teamCode)).status, 403);
  assert.equal((await call("load", null, adminCode, "https://untrusted.test")).status, 403);
  assert.equal((await seed(call)).version, 72);
  assert.equal((await seed(call)).status, 409);
  const loaded = await call("load");
  assert.deepEqual(loaded.state, { ...schedule, restrictions: [], holidays: [] });
  assert.deepEqual((await call("restrictions")).state, { restrictions: [], holidays: [] });
});

test("D1 allows personal vacation changes and preserves them on schedule writes", async (t) => {
  const call = await setup(t);
  await seed(call);
  assert.equal((await call("team", null, teamCode)).signedInPersonId, "beto");
  assert.equal((await call("", { ...vacation, personId: "ana" }, teamCode)).status, 403);
  const saved = await call("", vacation, teamCode);
  assert.equal(saved.ok, true);
  assert.equal((await call("", { ...vacation, id: "overlap" }, teamCode)).status, 400);
  const savedSchedule = await call("", { action: "save", version: 72, state: { ...schedule, restrictions: [] } });
  assert.equal(savedSchedule.version, 74);
  assert.equal(savedSchedule.state.restrictions[0].id, vacation.id);
  assert.equal((await call("", { action: "save", version: 72, state: schedule })).conflict, true);
  assert.equal((await call("", { ...vacation, action: "vacation-delete", revision: "old" }, teamCode)).status, 409);
  const removed = await call("", { ...vacation, action: "vacation-delete", revision: saved.vacations[0].revision }, teamCode);
  assert.deepEqual(removed.vacations, []);
});

test("D1 serializes conflicting vacation changes and lets admins manage holidays", async (t) => {
  const call = await setup(t);
  await seed(call);
  const simultaneous = await Promise.all([
    call("", vacation, teamCode),
    call("", { ...vacation, id: "overlap" }, teamCode),
  ]);
  assert.deepEqual(simultaneous.map((result) => result.status).sort(), [200, 400]);
  const holiday = { action: "restriction-save", kind: "holiday", id: "holiday", start: "2027-02-01", note: "Feriado teste" };
  assert.equal((await call("", holiday, teamCode)).status, 403);
  const snapshot = await call("", holiday);
  assert.equal(snapshot.holidays[0].name, holiday.note);
  assert.equal((await call("", { ...holiday, action: "restriction-delete", revision: snapshot.holidays[0].revision })).holidays.length, 0);
});

test("anonymous schedule downloads omit private restriction details and cannot write", async (t) => {
  const call = await setup(t);
  const record = { id: "private", personId: "beto", type: "Atestado", start: "2027-01-04", end: "2027-01-05", note: "Private note" };
  await call("", { action: "import", state: { ...schedule, restrictions: [record], holidays: [] } });
  const loaded = await call("public-load", null, "");
  assert.deepEqual(loaded.state.assignments, schedule.assignments);
  const expected = { id: record.id, personId: record.personId, type: "Outro impedimento", start: record.start, end: record.end };
  assert.deepEqual(loaded.state.restrictions, [expected]);
  assert.deepEqual((await call("public-restrictions", null, "")).state, { restrictions: [expected], holidays: [] });
  assert.deepEqual((await call("load")).state.restrictions, [record]);
  assert.equal((await call("", { action: "save", state: schedule }, "")).status, 401);
});

test("open vacation management accepts name selection and public administration without exposing private notes", async (t) => {
  const call = await setup(t, true);
  const medical = { id: "medical", personId: "ana", type: "Atestado", start: "2027-01-04", end: "2027-01-05", note: "Private note" };
  await call("", { action: "import", state: { ...schedule, restrictions: [medical], holidays: [] } });
  const team = await call("team", null, "");
  assert.equal(team.people.length, 2);
  assert.equal(team.restrictions, undefined);
  const vacationSaved = await call("", vacation, "");
  assert.equal(vacationSaved.vacations[0].personId, "beto");
  assert.equal((await call("", { ...vacation, personId: "ana", revision: vacationSaved.vacations[0].revision }, "")).status, 403);
  const list = await call("", { action: "restriction-list" }, "");
  const listed = list.restrictions.find((entry) => entry.id === medical.id);
  assert.equal(listed.type, "Outro impedimento");
  assert.equal(listed.note, undefined);
  const updated = await call("", { ...listed, end: "2027-01-06", action: "restriction-save" }, "");
  assert.equal(updated.ok, true);
  const actual = (await call("load")).state.restrictions.find((entry) => entry.id === medical.id);
  assert.deepEqual(actual, { ...medical, end: "2027-01-06", vacationPeriod: null, vacationYear: null });
  assert.equal((await call("", { action: "save", state: schedule }, "")).status, 401);
  assert.equal((await call("load", null, "")).status, 401);
  const savedHoliday = await call("", {
    action: "restriction-save", kind: "holiday", id: "holiday-open", start: "2027-02-01", note: "Feriado",
  }, "");
  assert.equal(savedHoliday.holidays[0].name, "Feriado");
  const deletedHoliday = await call("", {
    action: "restriction-delete", kind: "holiday", id: "holiday-open", revision: savedHoliday.holidays[0].revision,
  }, "");
  assert.deepEqual(deletedHoliday.holidays, []);
});

test("a short password with a space authorizes only schedule sends", async (t) => {
  const password = "Teste 123";
  const call = await setup(t, true, password);
  await seed(call);
  assert.equal((await call("load", null, password)).status, 403);
  assert.equal((await call("", { action: "restriction-list" }, password)).status, 403);
  assert.equal((await call("", { action: "save", version: 72, state: schedule })).status, 403);
  const result = await call("", { action: "save", version: 72, state: schedule }, password);
  assert.equal(result.version, 73);
  assert.equal(result.state, undefined);
});
