function isTeamVacation(r) {
  return String(r.type).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() === "ferias";
}

function assertCivilRange(start, end) {
  for (const key of [start, end]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !Number.isFinite(Date.parse(key + "T00:00:00Z")) || new Date(key + "T00:00:00Z").toISOString().slice(0, 10) !== key) throw new RequestError("Informe datas válidas.");
  }
  if (end < start) throw new RequestError("O término deve ser igual ou posterior ao início.");
}

function vacationDays(r) {
  return (Date.parse(r.end + "T00:00:00Z") - Date.parse(r.start + "T00:00:00Z")) / 86400000 + 1;
}

function validateTeamVacation(r, restrictions) {
  if (![1, 2, 3].includes(r.vacationPeriod) || !Number.isInteger(r.vacationYear) || r.vacationYear < 2000 || r.vacationYear > 2100) throw new Error("Informe período e competência válidos.");
  if (r.vacationPeriod === 1 && [0, 5, 6].includes(new Date(r.start + "T00:00:00Z").getUTCDay())) throw new Error("O primeiro período deve começar entre segunda e quinta-feira.");
  const own = restrictions.filter((other) => other.personId === r.personId && other.id !== r.id);
  if (own.some((other) => other.start <= r.end && other.end >= r.start)) throw new Error("Estas datas coincidem com férias ou outro impedimento seu já cadastrado.");
  const sameYear = own.filter((other) => isTeamVacation(other) && Number(other.vacationYear) === r.vacationYear);
  if (sameYear.length >= 3 || sameYear.some((other) => Number(other.vacationPeriod) === r.vacationPeriod)) throw new Error("Já existe esse período nesta competência, ou os três períodos já foram cadastrados.");
  const total = sameYear.reduce((sum, other) => sum + vacationDays(other), vacationDays(r));
  if (total > 30) throw new Error("O total desta competência ultrapassa 30 dias.");
  if (sameYear.length === 2 && total !== 30) throw new Error("Com três períodos, o total deve completar 30 dias.");
}

const SCHEDULE_KEYS = ["people", "assignments", "fixedAssignments", "monthlyShifts", "legacyImports"];
const RECORD_ID = /^[a-zA-Z0-9-]{1,100}$/;
const CODE = /^[A-Za-z0-9_-]{32,128}$/;
const encoder = new TextEncoder();

class RequestError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function scheduleFrom(state) {
  if (!state || !Array.isArray(state.people) || !Array.isArray(state.legacyImports)
      || SCHEDULE_KEYS.slice(1, 4).some((key) => !state[key] || typeof state[key] !== "object" || Array.isArray(state[key]))) {
    throw new RequestError("Estrutura da escala inválida.");
  }
  return Object.fromEntries(SCHEDULE_KEYS.map((key) => [key, state[key]]));
}

function equalCode(a, b) {
  if (typeof b !== "string" || a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

function identity(request, env) {
  const code = request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (code && env.SCHEDULE_SEND_PASSWORD && equalCode(code, env.SCHEDULE_SEND_PASSWORD)) {
    return { scheduleSender: true };
  }
  if (!code || !CODE.test(code)) throw new RequestError("Informe um código de acesso válido.", 401);
  if (CODE.test(env.ADMIN_ACCESS_CODE || "") && equalCode(code, env.ADMIN_ACCESS_CODE)) return { admin: true };
  const accounts = JSON.parse(env.TEAM_ACCESS_CODES || "{}");
  for (const [personId, token] of Object.entries(accounts)) {
    if (equalCode(code, token)) return { personId };
  }
  throw new RequestError("Código de acesso inválido.", 401);
}

async function revision(record, key) {
  const bytes = await crypto.subtle.sign("HMAC", key, encoder.encode(JSON.stringify(record)));
  return Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, "0")).join("");
}

async function withRevision(record, key) {
  return { ...record, revision: await revision(record, key) };
}

async function readState(db) {
  const row = await db.prepare("SELECT * FROM escala_state WHERE id = 1").first();
  return {
    ...row,
    schedule: JSON.parse(row.schedule),
    restrictions: JSON.parse(row.restrictions),
    holidays: JSON.parse(row.holidays),
  };
}

async function teamSnapshot(state, user) {
  const people = (state.schedule?.people || []).map(({ id, name }) => ({ id, name }));
  if (user.personId && !people.some((person) => person.id === user.personId)) {
    throw new RequestError("Este código não está vinculado a um plantonista ativo.", 403);
  }
  const vacations = await Promise.all(state.restrictions.filter(isTeamVacation).map(async (record) => {
    const { id, personId, start, end, vacationPeriod, vacationYear } = record;
    return { id, personId, start, end, vacationPeriod, vacationYear, revision: await revision(record, user.revisionKey) };
  }));
  if (!user.admin && !user.restrictionAdmin) return { ok: true, people, vacations, signedInPersonId: user.personId };
  return {
    ok: true, people, vacations,
    restrictions: await Promise.all(state.restrictions.map(async (record) => {
      if (user.admin) return withRevision(record, user.revisionKey);
      const { id, personId, type, start, end, vacationPeriod, vacationYear } = record;
      return {
        id, personId, type: publicRestrictionType(type), start, end, vacationPeriod, vacationYear,
        revision: await revision(record, user.revisionKey),
      };
    })),
    holidays: await Promise.all(state.holidays.map((record) => withRevision(record, user.revisionKey))),
  };
}

function restrictionResponse(row) {
  return {
    ok: true, exists: row.schedule_version > 0, version: row.version, updatedAt: row.updated_at,
    restrictionStorage: "independent-v1",
    state: { restrictions: JSON.parse(row.restrictions), holidays: JSON.parse(row.holidays) },
  };
}

async function readRestrictions(db) {
  const row = await db.prepare(
    "SELECT version, schedule_version, updated_at, restrictions, holidays FROM escala_state WHERE id = 1",
  ).first();
  return restrictionResponse(row);
}

async function importState(db, payload) {
  const schedule = scheduleFrom(payload.state);
  const { restrictions, holidays } = payload.state;
  if (!Array.isArray(restrictions) || !Array.isArray(holidays)) throw new RequestError("O backup deve incluir restrições e feriados.");
  restrictions.forEach(({ start, end }) => assertCivilRange(start, end));
  holidays.forEach(({ date }) => assertCivilRange(date, date));
  const version = Number.isSafeInteger(payload.version) && payload.version > 0 ? payload.version : 1;
  const updatedAt = new Date().toISOString();
  const saved = await db.prepare(
    "UPDATE escala_state SET schedule = ?, restrictions = ?, holidays = ?, version = ?, schedule_version = ?, updated_at = ? WHERE id = 1 AND schedule IS NULL",
  ).bind(JSON.stringify(schedule), JSON.stringify(restrictions), JSON.stringify(holidays), version, version, updatedAt).run();
  if (!saved.meta.changes) throw new RequestError("O banco já foi inicializado.", 409);
  return { ok: true, version, updatedAt };
}

async function saveSchedule(db, payload) {
  const schedule = JSON.stringify(scheduleFrom(payload.state));
  const version = Number(payload.version || 0);
  if (!Number.isSafeInteger(version) || version < 0) throw new RequestError("Versão inválida.");
  const updatedAt = new Date().toISOString();
  const row = await db.prepare(`
    UPDATE escala_state SET schedule = ?, version = version + 1, schedule_version = version + 1, updated_at = ?
    WHERE id = 1 AND schedule IS NOT NULL AND (? = 1 OR schedule_version <= ?)
    RETURNING version, schedule_version, restrictions, holidays, updated_at
  `).bind(schedule, updatedAt, Number(payload.force === true), version).first();
  if (row) return restrictionResponse(row);
  const current = await readRestrictions(db);
  if (!current.exists) throw new RequestError("Importe a escala atual antes de enviar alterações.", 409);
  return { ok: false, conflict: true, error: "Existe uma versão mais nova na nuvem.", currentVersion: current.version };
}

async function changeRecord(db, payload, user) {
  const team = !user.admin && !user.restrictionAdmin;
  const holiday = !team && payload.kind === "holiday";
  const deleting = payload.action.endsWith("-delete");
  if (typeof payload.id !== "string" || !RECORD_ID.test(payload.id)) throw new RequestError("Identificador inválido.");
  if (team && user.personId && payload.personId !== user.personId) throw new RequestError("O código permite editar somente as suas férias.", 403);

  for (let attempt = 0; attempt < 3; attempt++) {
    const state = await readState(db);
    if (!state.schedule) throw new RequestError("A escala ainda não foi importada.", 409);
    const records = holiday ? state.holidays : state.restrictions;
    const existing = records.find((record) => record.id === payload.id);
    if (team && existing && (!isTeamVacation(existing) || existing.personId !== payload.personId)) {
      throw new RequestError("Este registro não pertence às suas férias.", 403);
    }
    if ((existing && payload.revision !== await revision(existing, user.revisionKey)) || (!existing && (payload.revision || deleting))) {
      throw new RequestError("O registro mudou em outra tela. Atualize e tente de novo.", 409);
    }
    const next = records.filter((record) => record.id !== payload.id);
    if (!deleting) {
      const start = String(payload.start || "");
      const end = holiday ? start : String(payload.end || "");
      assertCivilRange(start, end);
      if (holiday) {
        const name = String(payload.note || "").trim();
        if (!name) throw new RequestError("Informe o nome do feriado.");
        next.push({ id: payload.id, date: start, name });
      } else {
        const personId = payload.personId;
        const preservePrivateType = user.restrictionAdmin && existing?.type === "Atestado" && payload.type === "Outro impedimento";
        const type = team ? "Férias" : preservePrivateType ? existing.type : payload.type;
        if (!state.schedule.people.some((person) => person.id === personId)) throw new RequestError("Selecione uma pessoa cadastrada.");
        if (!["Férias", "Curso", "Atestado", "Outro impedimento"].includes(type)) throw new RequestError("Tipo de restrição inválido.");
        const record = {
          id: payload.id, personId, type, start, end,
          note: user.admin ? String(payload.note || "") : existing?.note || "",
          vacationPeriod: null, vacationYear: null,
        };
        if (isTeamVacation(record)) {
          record.vacationPeriod = Number(payload.vacationPeriod);
          record.vacationYear = Number(payload.vacationYear);
          if (![1, 2, 3].includes(record.vacationPeriod) || !Number.isInteger(record.vacationYear)
              || record.vacationYear < 2000 || record.vacationYear > 2100) {
            throw new RequestError("Informe período e competência válidos.");
          }
          try {
            validateTeamVacation(record, state.restrictions);
          } catch (error) {
            if (team) throw new RequestError(error.message);
            if (payload.acceptWarnings !== true) return { ok: false, warning: true, error: error.message };
          }
        }
        next.push(record);
      }
    }
    const column = holiday ? "holidays" : "restrictions";
    const saved = await db.prepare(
      `UPDATE escala_state SET ${column} = ?, version = version + 1, updated_at = ? WHERE id = 1 AND version = ?`,
    ).bind(JSON.stringify(next), new Date().toISOString(), state.version).run();
    if (saved.meta.changes) return teamSnapshot({ ...state, [column]: next }, user);
  }
  throw new RequestError("Outra alteração foi salva ao mesmo tempo. Atualize e tente de novo.", 409);
}

function publicRestrictionType(type) {
  return ["Férias", "Curso"].includes(type) ? type : "Outro impedimento";
}

function publicRestrictions(restrictions) {
  return restrictions.map(({ id, personId, type, start, end }) => ({
    id, personId, type: publicRestrictionType(type), start, end,
  }));
}

async function loadSchedule(db, withPrivateDetails) {
  const { schedule, restrictions, holidays, version, updated_at } = await readState(db);
  return {
    ok: true, exists: Boolean(schedule), version, updatedAt: updated_at, restrictionStorage: "independent-v1",
    state: schedule && {
      ...schedule,
      people: withPrivateDetails ? schedule.people : schedule.people.map(({ id, name, baseShift }) => ({ id, name, baseShift })),
      restrictions: withPrivateDetails ? restrictions : publicRestrictions(restrictions),
      holidays,
    },
  };
}

async function publicResponse(db, action) {
  if (action === "public-load") return loadSchedule(db, false);
  const response = await readRestrictions(db);
  response.state.restrictions = publicRestrictions(response.state.restrictions);
  return response;
}

async function handle(request, env, user) {
  if (request.method === "GET") {
    const action = new URL(request.url).searchParams.get("action");
    if (action === "team") return teamSnapshot(await readState(env.DB), user);
    if (user.admin && action === "restrictions") return readRestrictions(env.DB);
    if (user.admin && action === "load") return loadSchedule(env.DB, true);
    throw new RequestError("Consulta indisponível para este acesso.", user.anonymous ? 401 : 403);
  }
  if (request.method !== "POST") throw new RequestError("Método inválido.", 405);
  const body = await request.text();
  if (encoder.encode(body).length > 1_500_000) throw new RequestError("A solicitação é grande demais.", 413);
  let payload;
  try { payload = JSON.parse(body); }
  catch { throw new RequestError("Solicitação inválida."); }
  if (!payload || typeof payload !== "object") throw new RequestError("Solicitação inválida.");
  if (payload.action === "save" && (user.scheduleSender || (user.admin && !env.SCHEDULE_SEND_PASSWORD))) {
    const saved = await saveSchedule(env.DB, payload);
    if (!saved.ok) return saved;
    return user.scheduleSender ? { ok: true, version: saved.version, updatedAt: saved.updatedAt } : saved;
  }
  if (user.admin) {
    if (payload.action === "import") return importState(env.DB, payload);
    if (payload.action === "restriction-list") return teamSnapshot(await readState(env.DB), user);
    if (["restriction-save", "restriction-delete"].includes(payload.action)) return changeRecord(env.DB, payload, user);
  } else if (!user.scheduleSender && ["vacation-save", "vacation-delete"].includes(payload.action)) {
    return changeRecord(env.DB, payload, user);
  } else if (user.anonymous) {
    const restrictedAdmin = { restrictionAdmin: true, revisionKey: user.revisionKey };
    if (payload.action === "restriction-list") return teamSnapshot(await readState(env.DB), restrictedAdmin);
    if (["restriction-save", "restriction-delete"].includes(payload.action)) return changeRecord(env.DB, payload, restrictedAdmin);
  }
  throw new RequestError("Operação indisponível para este acesso.", user.anonymous ? 401 : 403);
}

export default {
  async fetch(request, env) {
    const headers = { "Cache-Control": "no-store", Vary: "Origin" };
    const origin = request.headers.get("Origin");
    if (origin && origin !== env.SITE_ORIGIN) return Response.json({ ok: false, error: "Origem não autorizada." }, { status: 403, headers });
    if (origin) {
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
      headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    try {
      if (request.method === "GET") {
        const action = new URL(request.url).searchParams.get("action");
        if (action === "public-load" || action === "public-restrictions") {
          return Response.json(await publicResponse(env.DB, action), { headers });
        }
      }
      const anonymous = env.OPEN_VACATION_MANAGEMENT === "true" && !request.headers.has("Authorization");
      const user = anonymous ? { anonymous: true } : identity(request, env);
      user.revisionKey = await crypto.subtle.importKey(
        "raw", encoder.encode(env.ADMIN_ACCESS_CODE), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
      );
      return Response.json(await handle(request, env, user), { headers });
    } catch (error) {
      if (!(error instanceof RequestError)) console.error(error.name);
      return Response.json(
        { ok: false, error: error instanceof RequestError ? error.message : "Não foi possível concluir a operação na nuvem." },
        { status: error.status || 500, headers },
      );
    }
  },
};
