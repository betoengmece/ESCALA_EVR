const APP_VERSION = "2026.11.27.7";
const versionLabel = document.getElementById("app-version");
if (versionLabel) versionLabel.textContent = `v${APP_VERSION}`;

const STORAGE_KEY = "escala-evr-v1";
const UNDO_STORAGE_KEY = "escala-evr-undo-v1";
const D1_ENDPOINT = window.ESCALA_D1_ENDPOINT || "";
const D1_SESSION_KEY = D1_ENDPOINT ? `escala-evr-admin:${D1_ENDPOINT}` : "";
const SYNC_META_KEY = D1_ENDPOINT ? `escala-evr-sync-meta:${D1_ENDPOINT}` : "escala-evr-sync-meta-v1";
const SYNC_ENDPOINT = D1_ENDPOINT || "https://script.google.com/macros/s/AKfycbwBO_8h__5F1PpugzjocJn9DSzOJD50K7EQ3OSRf6zYoKscaFzRV-itFSS9lQhEw3w5mg/exec";
const SYNC_PASSWORD = "EVR 2026";
const UNDO_LIMIT = 100;
const UNDO_MAX_BYTES = 1800000;
const SHIFT_HOURS = {
  "24x72": 24,
  "12x36": 12,
  Comercial: 8,
  "Comercial Fixo": 8,
};
const REST_HOURS = {
  "24x72": 96,
  "12x36": 48,
  Comercial: 24,
  "Comercial Fixo": 24,
};
const SHIFT_TYPES = ["24x72", "12x36", "Comercial"];
const PERSON_SHIFT_TYPES = ["24x72", "12x36", "Comercial", "Comercial Fixo"];
const RESTRICTION_TYPES = ["Férias", "Curso", "Atestado", "Outro impedimento"];
const EMPTY_SLOT_ID = "vazio";
const LEGACY_CSV_IMPORT_KEY = "csv-escala-2025-08-v1";
const REPORT_START_KEY = "2026-04-01";
const UPDATED_PERSON_NAMES = {
  "c65c44d4-ac49-42f3-9759-e15a199c8715": "BRUNO A.",
  "c4f3919b-8794-4b47-be4d-f78954759557": "BRENO L.",
};

const defaultState = {
  people: [
    { id: "p1", name: "Ana Paula", baseShift: "24x72" },
    { id: "p2", name: "Bruno Lima", baseShift: "24x72" },
    { id: "p3", name: "Carla Souza", baseShift: "12x36" },
    { id: "p4", name: "Diego Alves", baseShift: "12x36" },
    { id: "p5", name: "Elisa Rocha", baseShift: "Comercial" },
    { id: "p6", name: "Felipe Nunes", baseShift: "Comercial" },
    { id: "p7", name: "Douglas Pereira", baseShift: "24x72" },
    { id: "p8", name: "Gabriel Santos", baseShift: "24x72" },
  ],
  assignments: {},
  fixedAssignments: {},
  monthlyShifts: {},
  restrictions: [],
  holidays: [],
  legacyImports: [],
};

let state = loadState();
let undoStack = loadUndoStack();
let syncMeta = loadSyncMeta();
let currentDate = new Date();
currentDate.setDate(1);
let draggedPersonId = null;
let draggedSourceDate = null;
let draggedSourceShift = null;
let reviewMode = true;
let editingRestrictionId = null;
let restrictionFilterValue = "active";
let restrictionPersonFilterValue = "all";
let rotationStartMonth = monthKey();
let pendingSyncForce = false;

const els = {
  tabs: document.querySelectorAll(".tab-button"),
  pages: document.querySelectorAll(".tab-page"),
  calendarGrid: document.getElementById("calendar-grid"),
  monthTitle: document.getElementById("month-title"),
  monthPicker: document.getElementById("month-picker"),
  prevMonth: document.getElementById("prev-month"),
  nextMonth: document.getElementById("next-month"),
  availableList: document.getElementById("available-list"),
  availableCount: document.getElementById("available-count"),
  autoFill: document.getElementById("auto-fill"),
  validateSchedule: document.getElementById("validate-schedule"),
  completeSchedule: document.getElementById("complete-schedule"),
  undoAction: document.getElementById("undo-action"),
  exportData: document.getElementById("export-data"),
  exportCsv: document.getElementById("export-csv"),
  copyExcel: document.getElementById("copy-excel"),
  importData: document.getElementById("import-data"),
  syncStatus: document.getElementById("sync-status"),
  syncPull: document.getElementById("sync-pull"),
  syncPush: document.getElementById("sync-push"),
  syncPasswordModal: document.getElementById("sync-password-modal"),
  syncPasswordForm: document.getElementById("sync-password-form"),
  syncPassword: document.getElementById("sync-password"),
  syncPasswordError: document.getElementById("sync-password-error"),
  syncPasswordCancel: document.getElementById("sync-password-cancel"),
  restoreLegacy: document.getElementById("restore-legacy"),
  importFile: document.getElementById("import-file"),
  checkScale: document.getElementById("check-scale"),
  clearMonth: document.getElementById("clear-month"),
  statsGrid: document.getElementById("stats-grid"),
  statsRanking: document.getElementById("stats-ranking"),
  personForm: document.getElementById("person-form"),
  personName: document.getElementById("person-name"),
  personShift: document.getElementById("person-shift"),
  peopleList: document.getElementById("people-list"),
  rotationStartMonth: document.getElementById("rotation-start-month"),
  rotationList: document.getElementById("rotation-list"),
  rotationDialog: document.getElementById("rotation-dialog"),
  rotationDialogContent: document.getElementById("rotation-dialog-content"),
  restrictionForm: document.getElementById("restriction-form"),
  restrictionPeople: document.getElementById("restriction-people"),
  restrictionType: document.getElementById("restriction-type"),
  restrictionVacationPeriod: document.getElementById("restriction-vacation-period"),
  restrictionVacationYear: document.getElementById("restriction-vacation-year"),
  restrictionStart: document.getElementById("restriction-start"),
  restrictionEnd: document.getElementById("restriction-end"),
  restrictionNote: document.getElementById("restriction-note"),
  restrictionFilter: document.getElementById("restriction-filter"),
  restrictionPersonFilter: document.getElementById("restriction-person-filter"),
  vacationCheck: document.getElementById("vacation-check"),
  restrictionList: document.getElementById("restriction-list"),
  holidayForm: document.getElementById("holiday-form"),
  holidayDate: document.getElementById("holiday-date"),
  holidayName: document.getElementById("holiday-name"),
  holidayList: document.getElementById("holiday-list"),
};

function applyUpdatedPersonNames(people) {
  return people.map((person) => Object.hasOwn(UPDATED_PERSON_NAMES, person.id)
    ? { ...person, name: UPDATED_PERSON_NAMES[person.id] }
    : person);
}

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  const initialState = window.INITIAL_ESCALA_STATE || defaultState;
  const loaded = saved ? JSON.parse(saved) : structuredClone(initialState);
  loaded.people = applyUpdatedPersonNames(loaded.people || []);
  const isInitialDemoTeam =
    loaded.people.length === 6 && ["p1", "p2", "p3", "p4", "p5", "p6"].every((id) => loaded.people.some((person) => person.id === id));
  if (isInitialDemoTeam) {
    loaded.people.push(
      { id: "p7", name: "Douglas Pereira", baseShift: "24x72" },
      { id: "p8", name: "Gabriel Santos", baseShift: "24x72" },
    );
  }
  loaded.assignments ||= {};
  loaded.fixedAssignments ||= {};
  loaded.monthlyShifts ||= {};
  loaded.restrictions ||= [];
  loaded.holidays ||= [];
  loaded.legacyImports ||= [];
  Object.keys(loaded.assignments).forEach((key) => {
    loaded.assignments[key] = normalizeAssignments(loaded.assignments[key]);
  });
  return loaded;
}

function loadUndoStack() {
  try {
    const saved = JSON.parse(localStorage.getItem(UNDO_STORAGE_KEY) || "[]");
    return Array.isArray(saved) ? saved.filter((item) => typeof item === "string").slice(-UNDO_LIMIT) : [];
  } catch (error) {
    return [];
  }
}

function loadSyncMeta(key = SYNC_META_KEY) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    return {
      version: Number(saved.version || 0),
      updatedAt: saved.updatedAt || null,
      lastSyncedAt: saved.lastSyncedAt || null,
      dirty: Boolean(saved.dirty),
    };
  } catch (error) {
    return { version: 0, updatedAt: null, lastSyncedAt: null, dirty: false };
  }
}

function persistSyncMeta() {
  localStorage.setItem(SYNC_META_KEY, JSON.stringify(syncMeta));
  updateSyncStatus();
}

function markSyncDirty() {
  syncMeta.dirty = true;
  persistSyncMeta();
}

function persistUndoStack() {
  while (undoStack.length > UNDO_LIMIT) undoStack.shift();
  while (undoStack.length && JSON.stringify(undoStack).length > UNDO_MAX_BYTES) undoStack.shift();
  while (undoStack.length) {
    try {
      localStorage.setItem(UNDO_STORAGE_KEY, JSON.stringify(undoStack));
      return;
    } catch (error) {
      undoStack.shift();
    }
  }
  localStorage.removeItem(UNDO_STORAGE_KEY);
}

function updateUndoButton() {
  if (!els?.undoAction) return;
  els.undoAction.disabled = undoStack.length === 0;
  els.undoAction.textContent = undoStack.length ? `Desfazer (${undoStack.length})` : "Desfazer";
}

function pushUndoSnapshot(previousRawState) {
  if (!previousRawState) return;
  if (undoStack[undoStack.length - 1] === previousRawState) return;
  undoStack.push(previousRawState);
}

function removeInternalStorageBackups(aggressive = false) {
  const removableKeys = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key) continue;
    if (key.startsWith(`${STORAGE_KEY}-before-restore-`) || (aggressive && key.startsWith(`${STORAGE_KEY}-before-`))) {
      removableKeys.push(key);
    }
  }
  removableKeys.forEach((key) => localStorage.removeItem(key));
}

function writePrimaryState(nextRawState, { preserveUndo = false } = {}) {
  try {
    localStorage.setItem(STORAGE_KEY, nextRawState);
    return true;
  } catch (error) {
    if (!preserveUndo) {
      undoStack = [];
      localStorage.removeItem(UNDO_STORAGE_KEY);
    }
    removeInternalStorageBackups(false);
  }

  try {
    localStorage.setItem(STORAGE_KEY, nextRawState);
    return true;
  } catch (error) {
    removeInternalStorageBackups(true);
  }

  try {
    localStorage.setItem(STORAGE_KEY, nextRawState);
    return true;
  } catch (error) {
    alert("O navegador está sem espaço para salvar a escala. Exporte um backup e limpe dados antigos do site no Chrome.");
    return false;
  }
}

function saveState(options = {}) {
  const nextRawState = JSON.stringify(state);
  const previousRawState = localStorage.getItem(STORAGE_KEY);
  const shouldKeepUndo = !options.skipUndo && previousRawState && previousRawState !== nextRawState;
  if (shouldKeepUndo) pushUndoSnapshot(previousRawState);
  const saved = writePrimaryState(nextRawState, options);
  if (saved && shouldKeepUndo) persistUndoStack();
  if (saved && !options.skipSyncDirty && previousRawState !== nextRawState) markSyncDirty();
  updateUndoButton();
  return saved;
}

function undoLastChange() {
  const previousRawState = undoStack.pop();
  if (!previousRawState) return;
  try {
    state = { ...normalizeLoadedState(JSON.parse(previousRawState)), restrictions: state.restrictions, holidays: state.holidays };
    persistUndoStack();
    saveState({ skipUndo: true });
    renderAll();
  } catch (error) {
    persistUndoStack();
    updateUndoButton();
    alert("Não consegui desfazer este movimento.");
  }
}

function normalizeLoadedState(value) {
  const normalizeDateKey = (dateValue) => {
    if (!dateValue) return "";
    if (dateValue instanceof Date && !Number.isNaN(dateValue.getTime())) return dateKey(dateValue);
    const text = String(dateValue).trim();
    const isoMatch = text.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoMatch) return isoMatch[1];
    const parsed = new Date(text);
    if (!Number.isNaN(parsed.getTime())) return dateKey(parsed);
    return text;
  };
  const normalizeMonthKeyValue = (monthValue) => {
    if (!monthValue) return "";
    if (monthValue instanceof Date && !Number.isNaN(monthValue.getTime())) return monthKey(monthValue);
    const text = String(monthValue).trim();
    const monthMatch = text.match(/^(\d{4}-\d{2})/);
    if (monthMatch) return monthMatch[1];
    const parsed = new Date(text);
    if (!Number.isNaN(parsed.getTime())) return monthKey(parsed);
    return text;
  };
  const loaded = {
    people: Array.isArray(value?.people) ? applyUpdatedPersonNames(value.people) : [],
    assignments: value?.assignments && typeof value.assignments === "object" ? value.assignments : {},
    fixedAssignments: value?.fixedAssignments && typeof value.fixedAssignments === "object" ? value.fixedAssignments : {},
    monthlyShifts: value?.monthlyShifts && typeof value.monthlyShifts === "object" ? value.monthlyShifts : {},
    restrictions: Array.isArray(value?.restrictions) ? value.restrictions : [],
    holidays: Array.isArray(value?.holidays) ? value.holidays : [],
    legacyImports: Array.isArray(value?.legacyImports) ? value.legacyImports : [],
  };
  loaded.assignments = Object.entries(loaded.assignments).reduce((normalized, [key, day]) => {
    const normalizedKey = normalizeDateKey(key);
    if (!normalizedKey) return normalized;
    const normalizedDay = normalizeAssignments(day);
    if (!normalized[normalizedKey]) normalized[normalizedKey] = normalizeAssignments({});
    SHIFT_TYPES.forEach((shift) => {
      normalized[normalizedKey][shift].push(...normalizedDay[shift]);
    });
    return normalized;
  }, {});
  Object.keys(loaded.assignments).forEach((key) => {
    loaded.assignments[key] = normalizeAssignments(loaded.assignments[key]);
  });
  loaded.fixedAssignments = Object.entries(loaded.fixedAssignments).reduce((normalized, [key, fixed]) => {
    const [dateValue, shift, personId] = key.split("|");
    const normalizedDate = normalizeDateKey(dateValue);
    if (!normalizedDate || !shift || !personId) return normalized;
    const valueObject = fixed && typeof fixed === "object" ? fixed : {};
    normalized[`${normalizedDate}|${shift}|${personId}`] = {
      originDate: normalizeDateKey(valueObject.originDate || normalizedDate),
      originShift: valueObject.originShift || shift,
    };
    return normalized;
  }, {});
  loaded.monthlyShifts = Object.entries(loaded.monthlyShifts).reduce((normalized, [key, shifts]) => {
    const normalizedKey = normalizeMonthKeyValue(key);
    if (!normalizedKey) return normalized;
    normalized[normalizedKey] = shifts && typeof shifts === "object" ? shifts : {};
    return normalized;
  }, {});
  loaded.restrictions = loaded.restrictions.map((restriction) => ({
    ...restriction,
    start: normalizeDateKey(restriction.start),
    end: normalizeDateKey(restriction.end),
    vacationPeriod: [1, 2, 3].includes(Number(restriction.vacationPeriod)) ? Number(restriction.vacationPeriod) : null,
    vacationYear: /^\d{4}$/.test(String(restriction.vacationYear || "")) ? Number(restriction.vacationYear) : null,
  }));
  loaded.holidays = loaded.holidays.map((holiday) => ({
    ...holiday,
    date: normalizeDateKey(holiday.date),
  }));
  return loaded;
}

function assertValidLoadedState(loaded) {
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const monthPattern = /^\d{4}-\d{2}$/;
  Object.keys(loaded.assignments || {}).forEach((key) => {
    if (!datePattern.test(key)) throw new Error(`Data inválida na escala: ${key}`);
  });
  Object.keys(loaded.fixedAssignments || {}).forEach((key) => {
    const [dateValue] = key.split("|");
    if (!datePattern.test(dateValue)) throw new Error(`Data inválida em card fixo: ${key}`);
  });
  Object.keys(loaded.monthlyShifts || {}).forEach((key) => {
    if (!monthPattern.test(key)) throw new Error(`Mês inválido em regimes mensais: ${key}`);
  });
  (loaded.restrictions || []).forEach((restriction) => {
    if (!datePattern.test(restriction.start) || !datePattern.test(restriction.end)) {
      throw new Error(`Data inválida em restrição: ${restriction.start || "sem início"} até ${restriction.end || "sem fim"}`);
    }
    if (restriction.vacationPeriod != null && ![1, 2, 3].includes(Number(restriction.vacationPeriod))) {
      throw new Error("Período de férias inválido.");
    }
    if (restriction.vacationYear != null && !/^\d{4}$/.test(String(restriction.vacationYear))) {
      throw new Error("Ano de competência das férias inválido.");
    }
  });
  (loaded.holidays || []).forEach((holiday) => {
    if (!datePattern.test(holiday.date)) throw new Error(`Data inválida em feriado: ${holiday.date || "sem data"}`);
  });
}

function normalizeLegacyText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function legacySlug(value) {
  return normalizeLegacyText(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const legacyPersonAliases = {
  BRUNO: ["BRUNO LIMA", "BRUNO A."],
  BRENO: ["BRENO L."],
  DOUGLAS: ["DOUGLAS PEREIRA"],
  GABRIEL: ["GABRIEL SANTOS"],
};

function findLegacyPersonByName(name) {
  const normalized = normalizeLegacyText(name);
  const alias = legacyPersonAliases[normalized];
  return state.people.find((person) => {
    const personName = normalizeLegacyText(person.name);
    return personName === normalized || alias?.includes(personName);
  });
}

function ensureLegacyPerson(legacyPerson) {
  const existing = findLegacyPersonByName(legacyPerson.name);
  if (existing) return existing.id;

  let id = `legacy-${legacySlug(legacyPerson.name) || Date.now()}`;
  let suffix = 2;
  while (state.people.some((person) => person.id === id)) {
    id = `legacy-${legacySlug(legacyPerson.name)}-${suffix}`;
    suffix += 1;
  }

  const person = {
    id,
    name: normalizeLegacyText(legacyPerson.name),
    baseShift: PERSON_SHIFT_TYPES.includes(legacyPerson.baseShift) ? legacyPerson.baseShift : "24x72",
  };
  state.people.push(person);
  return person.id;
}

function clearFixedAssignmentsForDate(key) {
  Object.keys(state.fixedAssignments || {}).forEach((fixedAssignmentKey) => {
    if (fixedAssignmentKey.startsWith(`${key}|`)) delete state.fixedAssignments[fixedAssignmentKey];
  });
}

function uniqueLegacyPeople(ids) {
  return [...new Set(ids.filter((id) => id && findPerson(id)))];
}

function addLegacyRestriction(restriction, personId, index, importKey) {
  const alreadyExists = state.restrictions.some((item) => {
    return (
      item.personId === personId &&
      item.type === restriction.type &&
      item.start === restriction.start &&
      item.end === restriction.end &&
      (item.note || "") === (restriction.note || "")
    );
  });
  if (alreadyExists) return;

  state.restrictions.push({
    id: `legacy-${importKey}-${index}`.replace(/[^a-z0-9-]/gi, "-"),
    personId,
    type: restriction.type,
    start: restriction.start,
    end: restriction.end,
    note: restriction.note || "",
  });
}

function removeDemoOnlyPeopleBeforeLegacyImport(legacyPeople) {
  const hasOnlyDemoPeople =
    state.people.length === defaultState.people.length &&
    defaultState.people.every((demoPerson) => state.people.some((person) => person.id === demoPerson.id && person.name === demoPerson.name)) &&
    Object.keys(state.assignments || {}).length === 0 &&
    Object.keys(state.monthlyShifts || {}).length === 0 &&
    (state.restrictions || []).length === 0;

  if (!hasOnlyDemoPeople) return;

  const legacyNames = new Set(legacyPeople.map((person) => normalizeLegacyText(person.name)));
  Object.values(legacyPersonAliases).flat().forEach((alias) => legacyNames.add(alias));
  state.people = state.people.filter((person) => legacyNames.has(normalizeLegacyText(person.name)));
}

function applyLegacyCsvData(options = {}) {
  const { force = false } = options;
  if (typeof window === "undefined") return;
  const legacy = window.LEGACY_CSV_DATA;
  if (!legacy || !legacy.assignments || !Array.isArray(legacy.people)) return;

  state.legacyImports ||= [];
  const importKey = legacy.version || LEGACY_CSV_IMPORT_KEY;
  if (!force && state.legacyImports.includes(importKey)) return;

  const backupKey = force ? `${STORAGE_KEY}-before-restore-${importKey}-${new Date().toISOString()}` : `${STORAGE_KEY}-before-${importKey}`;
  if (!localStorage.getItem(backupKey)) {
    localStorage.setItem(backupKey, JSON.stringify(state));
  }

  removeDemoOnlyPeopleBeforeLegacyImport(legacy.people);

  const personIdByLegacyName = {};
  legacy.people.forEach((legacyPerson) => {
    personIdByLegacyName[normalizeLegacyText(legacyPerson.name)] = ensureLegacyPerson(legacyPerson);
  });

  const importedMonths = new Set();
  Object.entries(legacy.assignments).forEach(([key, day]) => {
    importedMonths.add(key.slice(0, 7));
    const idsByShift = {};
    SHIFT_TYPES.forEach((shift) => {
      idsByShift[shift] = (Array.isArray(day?.[shift]) ? day[shift] : [])
        .map((name) => personIdByLegacyName[normalizeLegacyText(name)] || ensureLegacyPerson({ name, baseShift: shift }));
    });

    const assigned = new Set();
    const shift24 = uniqueLegacyPeople(idsByShift["24x72"]).slice(0, 2);
    shift24.forEach((personId) => assigned.add(personId));

    const shift12 = uniqueLegacyPeople(idsByShift["12x36"]).filter((personId) => !assigned.has(personId));
    shift12.forEach((personId) => assigned.add(personId));

    const commercial = uniqueLegacyPeople(idsByShift.Comercial).filter((personId) => !assigned.has(personId));

    clearFixedAssignmentsForDate(key);
    state.assignments[key] = normalizeAssignments({
      "24x72": shift24,
      "12x36": shift12,
      Comercial: commercial,
    });
  });

  importedMonths.forEach((key) => {
    state.monthlyShifts[key] ||= {};
    legacy.people.forEach((legacyPerson) => {
      const personId = personIdByLegacyName[normalizeLegacyText(legacyPerson.name)];
      if (personId && (force || !state.monthlyShifts[key][personId])) {
        state.monthlyShifts[key][personId] = PERSON_SHIFT_TYPES.includes(legacyPerson.baseShift) ? legacyPerson.baseShift : "24x72";
      }
    });
  });

  (legacy.restrictions || []).forEach((restriction, index) => {
    const personId = personIdByLegacyName[normalizeLegacyText(restriction.personName)] || findLegacyPersonByName(restriction.personName)?.id;
    if (personId) addLegacyRestriction(restriction, personId, index, importKey);
  });

  if (!state.legacyImports.includes(importKey)) state.legacyImports.push(importKey);
  saveState();
}

applyLegacyCsvData();

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function monthKey(date = currentDate) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function addMonthsKey(key, amount) {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(year, month - 1 + amount, 1, 12);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function formattedMonth(key) {
  const [year, month] = key.split("-").map(Number);
  const label = new Date(year, month - 1, 1, 12).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function getPersonShift(person, key = monthKey()) {
  return state.monthlyShifts?.[key]?.[person.id] || person.baseShift;
}

function getPersonShiftForDate(person, key) {
  return getPersonShift(person, key.slice(0, 7));
}

function getPersonShiftForDateById(personId, key) {
  const person = findPerson(personId);
  return person ? getPersonShiftForDate(person, key) : null;
}

function isCommercialRegime(shift) {
  return shift === "Comercial" || shift === "Comercial Fixo";
}

function scheduleColumnForRegime(shift) {
  return isCommercialRegime(shift) ? "Comercial" : shift;
}

function setPersonShift(personId, shift, key = monthKey()) {
  if (!state.monthlyShifts[key]) state.monthlyShifts[key] = {};
  state.monthlyShifts[key][personId] = shift;
  Object.keys(state.assignments).filter((dayKey) => dayKey.startsWith(`${key}-`)).forEach((dayKey) => {
    if (shift === "Comercial Fixo") {
      removePersonFromDay(personId, dayKey, "24x72");
      removePersonFromDay(personId, dayKey, "12x36");
    }
  });
}

function peopleIn12x36Month(key) {
  return state.people.filter((person) => getPersonShift(person, key) === "12x36");
}

function adjacent12x36Months(personId, key) {
  return [-1, 1]
    .map((offset) => addMonthsKey(key, offset))
    .filter((adjacentKey) => peopleIn12x36Month(adjacentKey).some((person) => person.id === personId));
}

function previous12x36Month(personId, key) {
  const previousKey = addMonthsKey(key, -1);
  return peopleIn12x36Month(previousKey).some((person) => person.id === personId) ? previousKey : null;
}

function rotationReturnShift(person, key) {
  for (let offset = 1; offset <= 24; offset += 1) {
    const previousShift = getPersonShift(person, addMonthsKey(key, -offset));
    if (previousShift !== "12x36") return previousShift;
  }
  return person.baseShift === "12x36" ? "24x72" : person.baseShift;
}

function removePersonFrom12x36Month(personId, key) {
  const person = findPerson(personId);
  if (!person || getPersonShift(person, key) !== "12x36") return;
  const returnShift = rotationReturnShift(person, key);
  if (returnShift === person.baseShift) {
    delete state.monthlyShifts?.[key]?.[personId];
    if (state.monthlyShifts?.[key] && !Object.keys(state.monthlyShifts[key]).length) delete state.monthlyShifts[key];
    return;
  }
  setPersonShift(personId, returnShift, key);
}

function alertConsecutive12x36(person, key, conflicts = adjacent12x36Months(person.id, key)) {
  const months = conflicts.map(formattedMonth).join(" e ");
  alert(`${person.name} já está no 12x36 em ${months}. Não é permitido repetir a mesma pessoa em meses consecutivos.`);
}

function shiftClass(shift) {
  return shift.toLowerCase().replace(/\s+/g, "-").replace("x", "x");
}

function fixedKey(dayKey, shift, personId) {
  return `${dayKey}|${shift}|${personId}`;
}

function isFixedAssignment(dayKey, shift, personId) {
  return Boolean(state.fixedAssignments?.[fixedKey(dayKey, shift, personId)]);
}

function getFixedAssignment(dayKey, shift, personId) {
  const value = state.fixedAssignments?.[fixedKey(dayKey, shift, personId)];
  if (!value) return null;
  return typeof value === "object" ? value : { originDate: dayKey, originShift: shift };
}

function setFixedAssignment(dayKey, shift, personId, originDate = dayKey, originShift = shift) {
  state.fixedAssignments ||= {};
  state.fixedAssignments[fixedKey(dayKey, shift, personId)] = { originDate, originShift };
}

function clearFixedAssignment(dayKey, shift, personId) {
  if (!state.fixedAssignments) return;
  delete state.fixedAssignments[fixedKey(dayKey, shift, personId)];
}

function hasFixedAssignmentInDay(personId, dayKey) {
  const day = getAssignments(dayKey);
  return SHIFT_TYPES.some((shift) => day[shift].includes(personId) && isFixedAssignment(dayKey, shift, personId));
}

function keepOnlyFixedAssignments(dayKey, shift) {
  const day = getAssignments(dayKey);
  day[shift] = day[shift].filter((personId) => {
    const keep = isFixedAssignment(dayKey, shift, personId) && findPerson(personId) && !isUnavailableForAssignment(personId, dayKey, shift);
    if (!keep) clearFixedAssignment(dayKey, shift, personId);
    return keep;
  });
  if (shift === "24x72" && day[shift].length > 2) {
    day[shift].slice(2).forEach((personId) => clearFixedAssignment(dayKey, shift, personId));
    day[shift] = day[shift].slice(0, 2);
  }
}

function formatDate(key) {
  return new Date(`${key}T12:00:00`).toLocaleDateString("pt-BR");
}

function daysInMonth(date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
}

function getMonthKeys() {
  const total = daysInMonth(currentDate);
  return Array.from({ length: total }, (_, index) => {
    const day = new Date(currentDate.getFullYear(), currentDate.getMonth(), index + 1);
    return dateKey(day);
  });
}

function normalizeAssignments(value) {
  if (Array.isArray(value)) {
    return { "24x72": value.slice(0, 2), "12x36": [], Comercial: [] };
  }
  return {
    "24x72": Array.isArray(value?.["24x72"]) ? value["24x72"].slice(0, 2) : [],
    "12x36": Array.isArray(value?.["12x36"]) ? value["12x36"] : [],
    Comercial: Array.isArray(value?.Comercial) ? value.Comercial : [],
  };
}

function getAssignments(dayKey) {
  if (!state.assignments[dayKey]) state.assignments[dayKey] = normalizeAssignments();
  if (Array.isArray(state.assignments[dayKey])) {
    state.assignments[dayKey] = normalizeAssignments(state.assignments[dayKey]);
  } else {
    SHIFT_TYPES.forEach((shift) => {
      if (!Array.isArray(state.assignments[dayKey][shift])) state.assignments[dayKey][shift] = [];
    });
    state.assignments[dayKey]["24x72"] = state.assignments[dayKey]["24x72"].slice(0, 2);
  }
  return state.assignments[dayKey];
}

function getPeopleInDay(dayKey) {
  const day = getAssignments(dayKey);
  return SHIFT_TYPES.flatMap((shift) => day[shift]);
}

function findPerson(id) {
  if (isEmptySlot(id)) return { id: EMPTY_SLOT_ID, name: "Vazio", baseShift: "24x72" };
  return state.people.find((person) => person.id === id);
}

function isEmptySlot(personId) {
  return personId === EMPTY_SLOT_ID;
}

function isRestricted(personId, key) {
  if (isEmptySlot(personId)) return false;
  return state.restrictions.some((restriction) => {
    return restriction.personId === personId && key >= restriction.start && key <= restriction.end;
  });
}

function isVacationRestriction(restriction) {
  return normalizeLegacyText(restriction?.type) === "FERIAS";
}

function isDayBeforeVacation(personId, key) {
  if (isEmptySlot(personId)) return false;
  const nextDay = addDaysKey(key, 1);
  return state.restrictions.some((restriction) => {
    return restriction.personId === personId && isVacationRestriction(restriction) && restriction.start === nextDay;
  });
}

function localTodayKey() {
  const now = new Date();
  return dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
}

function isHistoricalDate(key) {
  return key < localTodayKey();
}

function isVacationEveBlocked(personId, key, targetShift) {
  return targetShift === "24x72" && !isHistoricalDate(key) && isDayBeforeVacation(personId, key);
}

function isUnavailableForAssignment(personId, key, targetShift) {
  return isRestricted(personId, key) || isVacationEveBlocked(personId, key, targetShift);
}

function removeAssignmentsBlockedByRestriction(restriction) {
  const blockedStart = restriction.start < localTodayKey() ? localTodayKey() : restriction.start;
  Object.keys(state.assignments).forEach((key) => {
    if (key >= blockedStart && key <= restriction.end) {
      removePersonFromDay(restriction.personId, key);
    }
  });
  const vacationEve = addDaysKey(restriction.start, -1);
  if (isVacationRestriction(restriction) && !isHistoricalDate(vacationEve)) {
    removePersonFromDay(restriction.personId, vacationEve, "24x72");
  }
}

const nationalHolidayCache = new Map();
function nationalHolidayName(key) {
  if (nationalHolidayCache.has(key)) return nationalHolidayCache.get(key);
  const name = calculateNationalHolidayName(key);
  nationalHolidayCache.set(key, name);
  return name;
}

function calculateNationalHolidayName(key) {
  const match = /^(\d{4})-(\d{2}-\d{2})$/.exec(key);
  if (!match || Number(match[1]) < 2026) return null;
  const year = Number(match[1]);
  // Anonymous Gregorian computus: Easter Sunday determines Good Friday.
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = new Date(year, month - 1, day, 12);
  easter.setDate(easter.getDate() - 2);
  if (dateKey(easter) === key) return "Paixão de Cristo";
  const holidays = {
    "01-01": "Confraternização Universal",
    "04-21": "Tiradentes",
    "05-01": "Dia do Trabalho",
    "09-07": "Independência do Brasil",
    "10-12": "Nossa Senhora Aparecida",
    "11-02": "Finados",
    "11-15": "Proclamação da República",
    "11-20": "Dia Nacional de Zumbi e da Consciência Negra",
    "12-25": "Natal",
  };
  return holidays[match[2]] || null;
}

function localHolidayName(key) {
  const holidays = {
    "2026-05-11": "Aniversário de Mundo Novo (transferido)",
    "2026-10-11": "Criação de Mato Grosso do Sul",
    "2026-11-27": "Nossa Senhora das Graças, padroeira de Mundo Novo",
    "2027-05-13": "Aniversário de Mundo Novo",
    "2027-10-11": "Criação de Mato Grosso do Sul",
    "2027-11-27": "Nossa Senhora das Graças, padroeira de Mundo Novo",
  };
  return holidays[key] || null;
}

function isHoliday(key) {
  return Boolean(nationalHolidayName(key) || localHolidayName(key)) || state.holidays.some((holiday) => holiday.date === key);
}

function holidayLabelsForDay(key) {
  const registered = state.holidays.filter((holiday) => holiday.date === key);
  const nationalName = nationalHolidayName(key);
  const localName = localHolidayName(key);
  const labels = registered.map((holiday) => `Feriado: ${holiday.name}`);
  if (nationalName && !registered.length) labels.unshift(`Feriado nacional: ${nationalName}`);
  if (localName && !registered.length) labels.unshift(`Feriado local: ${localName}`);
  return labels;
}

function calendarRestrictionTracks(firstDay, lastDay) {
  const entries = state.restrictions.map((restriction) => {
    const start = isVacationRestriction(restriction) ? addDaysKey(restriction.start, -1) : restriction.start;
    return { restriction, start, name: findPerson(restriction.personId)?.name || "Pessoa" };
  }).filter(({ restriction, start }) => start <= lastDay && restriction.end >= firstDay)
    .sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name, "pt-BR"));

  const tracks = [];
  entries.forEach((entry) => {
    const freeTrack = tracks.find((track) => track.at(-1).restriction.end < entry.start);
    if (freeTrack) freeTrack.push(entry);
    else tracks.push([entry]);
  });
  return tracks;
}

function appendCalendarRestrictions(cell, key, tracks) {
  tracks.forEach((track, index) => {
    const entry = track.find(({ start, restriction }) => start <= key && key <= restriction.end);
    if (!entry) return;
    const { name, restriction } = entry;
    const vacationEve = key < restriction.start;
    const label = vacationEve ? "Véspera de férias" : restriction.type;
    const detail = vacationEve
      ? (isHistoricalDate(key) ? "24x72 histórico na véspera das férias" : "não escalar em 24x72 (férias amanhã)")
      : restriction.type;
    const chip = document.createElement("div");
    chip.className = "restriction-chip";
    chip.style.gridColumnStart = index + 1;
    chip.style.gridRowStart = 1;
    chip.textContent = `${name}: ${label}`;
    chip.title = `${name}: ${detail}`;
    cell.appendChild(chip);
  });
}

function findAssignment(personId, key) {
  const day = getAssignments(key);
  const shift = SHIFT_TYPES.find((item) => day[item].includes(personId));
  return shift ? { key, shift } : null;
}

function lastAssignmentBefore(personId, key) {
  const previous = Object.entries(state.assignments)
    .map(([assignmentKey]) => findAssignment(personId, assignmentKey))
    .filter((assignment) => assignment && assignment.key < key)
    .sort((a, b) => a.key.localeCompare(b.key))
    .pop();
  return previous || null;
}

function hoursSinceLastShift(personId, key) {
  const last = lastAssignmentBefore(personId, key);
  if (!last) return Infinity;
  return effectiveHoursBetween(personId, last.key, key, sourceRestShift(personId, last));
}

function respectsRest(personId, key) {
  const last = lastAssignmentBefore(personId, key);
  if (!last) return true;
  if (hasSuspensionBetween(personId, last.key, key)) return true;
  const sourceShift = sourceRestShift(personId, last);
  return hoursSinceLastShift(personId, key) >= REST_HOURS[sourceShift];
}

function nextAssignmentAfter(personId, key) {
  const next = Object.entries(state.assignments)
    .map(([assignmentKey]) => findAssignment(personId, assignmentKey))
    .filter((assignment) => assignment && assignment.key > key)
    .sort((a, b) => a.key.localeCompare(b.key))
    .shift();
  return next || null;
}

function respectsRestAround(personId, key, targetShift) {
  if (!respectsRest(personId, key)) return false;
  const next = nextAssignmentAfter(personId, key);
  if (!next) return true;
  const currentShift = sourceRestShift(personId, { key, shift: targetShift });
  return effectiveHoursBetween(personId, key, next.key, currentShift) >= REST_HOURS[currentShift];
}

function dayDistance(startKey, endKey) {
  const start = new Date(`${startKey}T12:00:00`);
  const end = new Date(`${endKey}T12:00:00`);
  return Math.round((end - start) / 864e5);
}

function addDaysKey(key, days) {
  const date = new Date(`${key}T12:00:00`);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

function isWeekend(key) {
  const day = new Date(`${key}T12:00:00`).getDay();
  return day === 0 || day === 6;
}

function isBusinessWorkday(key) {
  return !isWeekend(key) && !isHoliday(key);
}

function isRestSuspendedDay(personId, key) {
  return state.restrictions.some((restriction) => {
    // QUALQUER restrição (Férias, Curso, Atestado, etc.) suspende a contagem de descanso.
    return restriction.personId === personId && key >= restriction.start && key <= restriction.end;
  });
}

function hasPersonalRestrictionDay(personId, key) {
  return state.restrictions.some((restriction) => {
    return restriction.personId === personId && key >= restriction.start && key <= restriction.end;
  });
}

function hasSuspensionBetween(personId, startKey, endKey) {
  const distance = dayDistance(startKey, endKey);
  for (let offset = 1; offset < distance; offset += 1) {
    if (hasPersonalRestrictionDay(personId, addDaysKey(startKey, offset))) {
      return true;
    }
  }
  return false;
}

function suspensionDaysBetween(personId, startKey, endKey) {
  const distance = dayDistance(startKey, endKey);
  let total = 0;
  for (let offset = 1; offset < distance; offset += 1) {
    if (isRestSuspendedDay(personId, addDaysKey(startKey, offset))) total += 1;
  }
  return total;
}

function effectiveDayDistance(personId, startKey, endKey) {
  return Math.max(0, dayDistance(startKey, endKey) - suspensionDaysBetween(personId, startKey, endKey));
}

function commercialEffectiveDayDistance(personId, startKey, endKey) {
  const distance = dayDistance(startKey, endKey);
  let total = 0;
  for (let offset = 1; offset <= distance; offset += 1) {
    const key = addDaysKey(startKey, offset);
    if (isBusinessWorkday(key) && !hasPersonalRestrictionDay(personId, key)) total += 1;
  }
  return total;
}

function sourceRestShift(personId, assignment) {
  // Se o plantão realizado foi 24x72 ou 12x36, o descanso deve ser baseado nesse trabalho,
  // mesmo que a pessoa seja do regime Comercial.
  if (assignment.shift === "24x72" || assignment.shift === "12x36") return assignment.shift;

  const monthlyShift = getPersonShiftForDateById(personId, assignment.key);
  if (isCommercialRegime(monthlyShift)) return "Comercial";
  return assignment.shift;
}

function effectiveHoursBetween(personId, startKey, endKey, sourceShift) {
  if (isCommercialRegime(sourceShift)) {
    return commercialEffectiveDayDistance(personId, startKey, endKey) * 24;
  }
  return effectiveDayDistance(personId, startKey, endKey) * 24;
}

function restBalanceForAssignment(personId, key) {
  if (isEmptySlot(personId)) return 0;
  const previous = lastAssignmentBefore(personId, key);
  if (!previous) return 0;

  const sourceShift = sourceRestShift(personId, previous);
  const expectedGapDays = REST_HOURS[sourceShift] / 24;
  const actualGapDays = isCommercialRegime(sourceShift) ? commercialEffectiveDayDistance(personId, previous.key, key) : effectiveDayDistance(personId, previous.key, key);
  const balance = expectedGapDays - actualGapDays;
  return balance;
}

function restBalanceClass(balance) {
  if (balance > 0) return "owes-rest";
  if (balance < 0) return "extra-rest";
  return "";
}

function isRestrictionSuspendedRestBalance(personId, key) {
  const previous = lastAssignmentBefore(personId, key);
  return Boolean(previous && hasSuspensionBetween(personId, previous.key, key));
}

function restBalanceLabel(balance) {
  if (balance > 0) return `+${balance}`;
  return String(balance);
}

function cardRuleIssues(person, key, shift) {
  if (!person || !key || !shift || isEmptySlot(person.id)) return [];
  const issues = [];
  const personShift = getPersonShiftForDate(person, key);
  if (isRestricted(person.id, key)) {
    issues.push({ category: "restriction", message: "Pessoa possui restrição cadastrada neste dia." });
  }
  if (shift === "24x72" && isDayBeforeVacation(person.id, key)) {
    issues.push({
      category: "vacation-eve",
      message: isHistoricalDate(key)
        ? "Irregularidade histórica: pessoa trabalhou no dia imediatamente anterior às férias. O registro foi preservado."
        : "Pessoa não pode ser escalada no dia imediatamente anterior às férias.",
    });
  }
  if (personShift === "Comercial Fixo" && shift !== "Comercial") {
    issues.push({ category: "fixed-regime", message: "Comercial Fixo deve ficar apenas na coluna Comercial." });
  }
  const previousRotationMonth = shift === "12x36" && personShift === "12x36"
    ? previous12x36Month(person.id, key.slice(0, 7))
    : null;
  if (previousRotationMonth) {
    issues.push({
      category: "rotation-repeat",
      message: `Rodízio repetido: pessoa também estava no 12x36 em ${formattedMonth(previousRotationMonth)}.`,
    });
  }
  if (shift === "24x72" && getAssignments(key)["24x72"].length > 2) {
    issues.push({ category: "capacity", message: "24x72 está com mais de 2 plantonistas neste dia." });
  }
  return issues;
}

function personCard(person, subtitle = null, sourceDate = null, sourceShift = null) {
  const personShift = sourceDate ? getPersonShiftForDate(person, sourceDate) : getPersonShift(person);
  const label = subtitle || personShift;
  const card = document.createElement("div");
  card.className = `person-card shift-${shiftClass(personShift)}`;
  if (isEmptySlot(person.id)) card.classList.add("is-empty-slot");
  if (sourceDate && sourceShift && isFixedAssignment(sourceDate, sourceShift, person.id)) {
    card.classList.add("is-fixed");
    card.title = "Card fixo manual";
  }
  const restBalance = sourceDate && reviewMode ? restBalanceForAssignment(person.id, sourceDate) : 0;
  const suspendedRestBalance = sourceDate && reviewMode && restBalance && isRestrictionSuspendedRestBalance(person.id, sourceDate);
  if (restBalance) {
    card.classList.add("has-rest-alert", suspendedRestBalance ? "suspended-rest" : restBalanceClass(restBalance));
  }
  const issues = sourceDate && sourceShift ? cardRuleIssues(person, sourceDate, sourceShift) : [];
  if (issues.length) card.classList.add("has-rule-alert", `rule-${issues[0].category}`);
  card.draggable = true;
  card.dataset.personId = person.id;
  if (sourceDate) card.dataset.sourceDate = sourceDate;
  if (sourceShift) card.dataset.sourceShift = sourceShift;
  const removeButton = sourceDate ? '<button class="card-remove" type="button" title="Remover card">×</button>' : "";
  const restBadgeTitle = suspendedRestBalance
    ? `Saldo pós-restrição: ${restBalance > 0 ? `voltou ${restBalance} dia(s) antes` : `voltou ${Math.abs(restBalance)} dia(s) depois`} da folga compensatória.`
    : restBalance > 0
      ? `Folga insuficiente: voltou ${restBalance} dia(s) antes do previsto.`
      : `Folga a mais: voltou ${Math.abs(restBalance)} dia(s) depois do previsto.`;
  const restBadge = restBalance ? `<b class="rest-badge" title="${restBadgeTitle}">${restBalanceLabel(restBalance)}</b>` : "";
  const warningBadges = issues.length
    ? `<span class="rule-alerts">${issues.map((issue) => `<b class="rule-alert issue-${issue.category}" title="${escapeHtmlValue(issue.message)}">!</b>`).join("")}</span>`
    : "";
  card.innerHTML = `<strong title="${escapeHtmlValue(person.name)}">${escapeHtmlValue(person.name)}</strong><span class="person-card-label" title="${escapeHtmlValue(label)}">${escapeHtmlValue(label)}</span>${restBadge}${warningBadges}${removeButton}`;
  card.querySelector(".card-remove")?.addEventListener("click", (event) => {
    event.stopPropagation();
    removePersonFromDay(person.id, sourceDate, sourceShift);
    saveState();
    renderAll();
  });
  card.addEventListener("dragstart", () => {
    draggedPersonId = person.id;
    draggedSourceDate = sourceDate;
    draggedSourceShift = sourceShift;
  });
  card.addEventListener("dragend", () => {
    draggedPersonId = null;
    draggedSourceDate = null;
    draggedSourceShift = null;
    document.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
  });
  return card;
}

function attachDropZone(element, onDrop) {
  element.addEventListener("dragover", (event) => {
    event.preventDefault();
    element.classList.add("drag-over");
  });
  element.addEventListener("dragleave", () => element.classList.remove("drag-over"));
  element.addEventListener("drop", (event) => {
    event.preventDefault();
    element.classList.remove("drag-over");
    if (draggedPersonId) onDrop(draggedPersonId);
  });
}

function renderAvailable() {
  els.availableList.innerHTML = "";
  state.people.forEach((person) => els.availableList.appendChild(personCard(person, getPersonShift(person))));
  if (!state.people.length) {
    els.availableList.innerHTML = '<div class="empty-state">Cadastre pessoas na aba Equipe.</div>';
  }
  els.availableCount.textContent = state.people.length;
}

function renderCalendar() {
  const keys = getMonthKeys();
  const restrictionTracks = calendarRestrictionTracks(keys[0], keys.at(-1));
  const monthName = currentDate.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  els.monthTitle.textContent = monthName.charAt(0).toUpperCase() + monthName.slice(1);
  els.monthPicker.value = monthKey();
  els.calendarGrid.innerHTML = "";
  applyScaleColumnWidths(keys);
  els.calendarGrid.style.setProperty("--restriction-tracks", Math.max(1, restrictionTracks.length));

  const header = document.createElement("div");
  header.className = "scale-row scale-head";
  header.innerHTML = `
    <div class="year-cell">Ano</div>
    <div class="month-cell">Mês</div>
    <div>Dia</div>
    <div>Sem</div>
    <div>24x72</div>
    <div>
      <button type="button" class="rotation-header-button" aria-haspopup="dialog" title="Editar plantonistas 12x36 do mês">
        <span>12x36 <span class="rotation-header-edit" aria-hidden="true">✎</span></span>
        <span class="rotation-header-names"></span>
      </button>
    </div>
    <div>Comercial</div>
    <div>Restrições</div>
    <div>Status</div>
  `;
  const rotationButton = header.querySelector(".rotation-header-button");
  rotationButton.querySelector(".rotation-header-names").textContent = sorted12x36People(monthKey())
    .map((person) => person.name).join(", ") || "Sem plantonista";
  rotationButton.addEventListener("click", () => {
    render12x36RotationDialog();
    els.rotationDialog.showModal();
  });
  els.calendarGrid.appendChild(header);

  keys.forEach((key) => {
    const fullDate = new Date(`${key}T12:00:00`);
    const day = fullDate.getDate();
    const year = fullDate.getFullYear();
    const month = fullDate.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
    const weekday = fullDate.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
    const assigned = getAssignments(key);
    const assigned24 = assigned["24x72"];
    const capacityClass = assigned24.length >= 2 ? "full" : "missing";
    const row = document.createElement("div");
    row.className = `scale-row ${fullDate.getDay() === 0 || fullDate.getDay() === 6 ? "weekend" : ""}`;
    row.innerHTML = `
      <div class="date-cell year-cell" title="${year}">${key.slice(2, 4)}</div>
      <div class="date-cell month-cell" title="${monthName}">${month}</div>
      <div class="date-cell">${day}</div>
      <div class="weekday-cell">${weekday}</div>
      <div class="scale-slot drop-zone" data-date="${key}" data-shift="24x72"><button class="add-card-button" type="button" title="Adicionar card">+</button></div>
      <div class="scale-slot drop-zone" data-date="${key}" data-shift="12x36"><button class="add-card-button" type="button" title="Adicionar card">+</button></div>
      <div class="scale-slot drop-zone" data-date="${key}" data-shift="Comercial"><button class="add-card-button" type="button" title="Adicionar card">+</button></div>
      <div class="restriction-cell"></div>
      <div><span class="capacity ${capacityClass}">${assigned24.length}/2</span></div>
    `;

    row.querySelectorAll(".drop-zone").forEach((area) => {
      attachDropZone(area, (personId) => assignPerson(personId, key, area.dataset.shift));
      area.querySelector(".add-card-button").addEventListener("click", (event) => {
        event.stopPropagation();
        addCardByClick(key, area.dataset.shift);
      });
    });

    SHIFT_TYPES.forEach((shift) => {
      const cell = row.querySelector(`[data-shift="${shift}"]`);
      const personIds = assigned[shift].filter((id) => !isEmptySlot(id));
      if (shift === "24x72" && assigned[shift].some(isEmptySlot)) personIds.splice(1, 0, EMPTY_SLOT_ID);
      personIds.forEach((personId) => {
        const person = findPerson(personId);
        if (!person) return;
        const personShift = getPersonShiftForDate(person, key);
        const subtitle = personShift === shift || (personShift === "Comercial Fixo" && shift === "Comercial") ? personShift : `Remanejado de ${personShift}`;
        cell.insertBefore(personCard(person, subtitle, key, shift), cell.querySelector(".add-card-button"));
      });
    });

    const restrictionCell = row.querySelector(".restriction-cell");
    appendCalendarRestrictions(restrictionCell, key, restrictionTracks);
    holidayLabelsForDay(key).forEach((label) => {
      const chip = document.createElement("div");
      chip.className = "holiday-chip";
      chip.textContent = label;
      restrictionCell.appendChild(chip);
    });

    els.calendarGrid.appendChild(row);
  });
}

function applyScaleColumnWidths(keys) {
  const maxCards = { "24x72": 0, "12x36": 0, Comercial: 0 };
  keys.forEach((key) => {
    const day = getAssignments(key);
    SHIFT_TYPES.forEach((shift) => {
      maxCards[shift] = Math.max(maxCards[shift], day[shift].length);
    });
    if (day["24x72"].some(isEmptySlot)) maxCards["24x72"] = Math.max(maxCards["24x72"], 2);
  });

  const widthFor = (count, fallback = 92) => {
    if (!count) return `${fallback}px`;
    return `max(${fallback}px, calc(${count} * (var(--person-card-width) + 4px) + 30px))`;
  };

  els.calendarGrid.style.setProperty("--col-24", widthFor(maxCards["24x72"], 170));
  els.calendarGrid.style.setProperty("--col-12", widthFor(maxCards["12x36"], 92));
  els.calendarGrid.style.setProperty("--col-comercial", widthFor(maxCards.Comercial, 92));
}

function removePersonFromDay(personId, key, shift = null, options = {}) {
  const { clearFixed = true } = options;
  const day = getAssignments(key);
  const shifts = shift ? [shift] : SHIFT_TYPES;
  shifts.forEach((item) => {
    day[item] = day[item].filter((id) => id !== personId);
    if (clearFixed) clearFixedAssignment(key, item, personId);
  });
}

function countAssignmentsUntil(personId, targetShift, key) {
  return Object.keys(state.assignments).filter((assignmentKey) => {
    return assignmentKey < key && getAssignments(assignmentKey)[targetShift].includes(personId);
  }).length;
}

function assignPerson(personId, key, targetShift) {
  const person = findPerson(personId);
  if (!person || !targetShift) return;
  if (isEmptySlot(personId) && targetShift !== "24x72") return;
  if (!isEmptySlot(personId) && isRestricted(personId, key)) {
    alert(`${person.name} possui restrição cadastrada em ${formatDate(key)}.`);
    return;
  }
  if (!isEmptySlot(personId) && isVacationEveBlocked(personId, key, targetShift)) {
    alert(`${person.name} não pode ser escalado(a) no 24x72 em ${formatDate(key)}, pois as férias começam no dia seguinte.`);
    return;
  }
  const originDate = draggedSourceDate || key;
  const originShift = draggedSourceShift || targetShift;
  const sourceSnapshot =
    draggedSourceDate && draggedSourceShift
      ? {
          key: draggedSourceDate,
          shift: draggedSourceShift,
          wasFixed: isFixedAssignment(draggedSourceDate, draggedSourceShift, personId),
        }
      : null;

  if (sourceSnapshot && (sourceSnapshot.key !== key || sourceSnapshot.shift !== targetShift)) {
    removePersonFromDay(personId, sourceSnapshot.key, sourceSnapshot.shift);
  }

  SHIFT_TYPES.forEach((shift) => {
    if (shift !== targetShift) removePersonFromDay(personId, key, shift);
  });

  const targetAssignments = getAssignments(key)[targetShift];
  if (!targetAssignments.includes(personId)) {
    targetAssignments.push(personId);
    setFixedAssignment(key, targetShift, personId, originDate, originShift);
  }

  const targetHasCard = getAssignments(key)[targetShift].includes(personId);
  if (!targetHasCard && sourceSnapshot) {
    const sourceAssignments = getAssignments(sourceSnapshot.key)[sourceSnapshot.shift];
    if (!sourceAssignments.includes(personId)) sourceAssignments.push(personId);
    if (sourceSnapshot.wasFixed) setFixedAssignment(sourceSnapshot.key, sourceSnapshot.shift, personId, sourceSnapshot.key, sourceSnapshot.shift);
  }
  saveState();
  renderAll();
}

function addCardByClick(key, targetShift) {
  const options = state.people
    .filter((person) => !getAssignments(key)[targetShift].includes(person.id))
    .filter((person) => !isUnavailableForAssignment(person.id, key, targetShift));
  if (targetShift === "24x72") options.push(findPerson(EMPTY_SLOT_ID));
  if (!options.length) return;
  const list = options.map((person, index) => `${index + 1}. ${person.name} (${getPersonShift(person)})`).join("\n");
  const answer = prompt(`Adicionar em ${formatDate(key)} - ${targetShift}\n\n${list}\n\nDigite o número:`);
  if (!answer) return;
  const person = options[Number(answer) - 1];
  if (!person) return;
  assignPerson(person.id, key, targetShift);
}

function removeFromSourceDay(personId) {
  if (!draggedSourceDate) return;
  removePersonFromDay(personId, draggedSourceDate, draggedSourceShift);
  saveState();
  renderAll();
}

function calculateCumulativeBalanceToDate(personId, targetKey) {
  if (isEmptySlot(personId)) return 0;
  let total = 0;
  Object.keys(state.assignments)
    .filter((k) => k < targetKey)
    .sort((a, b) => a.localeCompare(b))
    .forEach((k) => {
      const day = getAssignments(k);
      if (SHIFT_TYPES.some((shift) => day[shift].includes(personId))) {
        total += restBalanceForAssignment(personId, k);
      }
    });
  return total;
}

function pairSignature(pair) {
  return pair.join("|");
}

function orderedReal24Pair(key) {
  const pair = getAssignments(key)["24x72"].filter((personId) => !isEmptySlot(personId) && findPerson(personId));
  return pair.length === 2 ? pair : null;
}

function fallback24Pairs(monthKeys) {
  const people24 = state.people.filter((person) => getPersonShift(person) === "24x72" && monthKeys.some((key) => !isUnavailableForAssignment(person.id, key, "24x72")));
  const pairs = [];
  for (let index = 0; index < people24.length; index += 2) {
    const first = people24[index]?.id;
    const second = people24[index + 1]?.id || people24[0]?.id;
    if (first && second && first !== second) pairs.push([first, second]);
  }
  return pairs;
}

function extend24PairCycle(pairs, monthKeys) {
  const covered = new Set(pairs.flat());
  const missing = state.people
    .filter((person) => getPersonShift(person) === "24x72")
    .filter((person) => monthKeys.some((key) => !isUnavailableForAssignment(person.id, key, "24x72")))
    .filter((person) => !covered.has(person.id));

  const expanded = [...pairs];
  for (let index = 0; index < missing.length; index += 2) {
    const first = missing[index];
    const second = missing[index + 1] || state.people.find((person) => {
      return getPersonShift(person) === "24x72" && person.id !== first.id && monthKeys.some((key) => !isUnavailableForAssignment(person.id, key, "24x72"));
    });
    if (first && second) expanded.push([first.id, second.id]);
  }
  return expanded;
}

function getHistorical24PairCycle(monthKeys) {
  const firstKey = monthKeys[0];
  const historyPairs = Object.keys(state.assignments)
    .filter((key) => key < firstKey)
    .sort((a, b) => a.localeCompare(b))
    .map((key) => orderedReal24Pair(key))
    .filter(Boolean);

  if (!historyPairs.length) {
    return { pairs: fallback24Pairs(monthKeys), startIndex: 0 };
  }

  const reversedCycle = [];
  const seen = new Set();
  for (let index = historyPairs.length - 1; index >= 0; index -= 1) {
    const pair = historyPairs[index];
    const signature = pairSignature(pair);
    if (seen.has(signature) && reversedCycle.length > 1) break;
    if (!seen.has(signature)) {
      seen.add(signature);
      reversedCycle.push(pair);
    }
  }

  const pairs = extend24PairCycle(reversedCycle.reverse(), monthKeys);
  const lastSignature = pairSignature(historyPairs[historyPairs.length - 1]);
  const lastIndex = pairs.findIndex((pair) => pairSignature(pair) === lastSignature);
  return { pairs, startIndex: lastIndex >= 0 ? (lastIndex + 1) % pairs.length : 0 };
}

function canUsePersonOnDay(personId, key, targetShift) {
  const person = findPerson(personId);
  if (!person || isEmptySlot(personId)) return false;
  if (isUnavailableForAssignment(personId, key, targetShift)) return false;
  if (hasFixedAssignmentInDay(personId, key)) return false;
  if (getPersonShiftForDate(person, key) === "Comercial Fixo" && targetShift !== "Comercial") return false;
  if (getPeopleInDay(key).includes(personId)) return false;
  return true;
}

function restIndexCandidateScore(person, key, targetShift, monthKeys) {
  const balance = restBalanceForAssignment(person.id, key);
  const cumulative = calculateCumulativeBalanceToDate(person.id, key);
  const projected = cumulative + balance;
  const personShift = getPersonShiftForDate(person, key);
  const regimePenalty = personShift === targetShift ? 0 : personShift === "24x72" ? 1 : personShift === "12x36" ? 2 : 4;
  const workedThisMonth = countMonthTotalAssignments(person.id, monthKeys);

  return {
    person,
    balance,
    projected,
    regimePenalty,
    workedThisMonth,
  };
}

function compareRestIndexCandidates(a, b) {
  const absA = Math.abs(a.balance);
  const absB = Math.abs(b.balance);
  if (absA !== absB) return absA - absB;
  if ((a.balance < 0) !== (b.balance < 0)) return a.balance < 0 ? -1 : 1;
  if (Math.abs(a.projected) !== Math.abs(b.projected)) return Math.abs(a.projected) - Math.abs(b.projected);
  if (a.regimePenalty !== b.regimePenalty) return a.regimePenalty - b.regimePenalty;
  if (a.workedThisMonth !== b.workedThisMonth) return a.workedThisMonth - b.workedThisMonth;
  return a.person.name.localeCompare(b.person.name);
}

function chooseBalancedCandidate(key, targetShift, monthKeys) {
  const candidates = state.people
    .filter((person) => canUsePersonOnDay(person.id, key, targetShift))
    .map((person) => restIndexCandidateScore(person, key, targetShift, monthKeys))
    .sort(compareRestIndexCandidates);

  return candidates[0]?.person || null;
}

function placePersonInShift(key, targetShift, personId) {
  const day = getAssignments(key);
  SHIFT_TYPES.forEach((shift) => {
    if (shift !== targetShift) day[shift] = day[shift].filter((id) => id !== personId);
  });
  if (!day[targetShift].includes(personId)) day[targetShift].push(personId);
}

function fill24DayWithPreferredPair(key, preferredPair, monthKeys) {
  const day = getAssignments(key);
  day["24x72"] = day["24x72"].filter((personId) => {
    return isFixedAssignment(key, "24x72", personId) && findPerson(personId) && !isUnavailableForAssignment(personId, key, "24x72");
  }).slice(0, 2);

  const fixedCount = day["24x72"].length;
  if (fixedCount >= 2) return day["24x72"];

  preferredPair.forEach((personId) => {
    if (day["24x72"].length >= 2) return;
    if (day["24x72"].includes(personId)) return;
    if (!canUsePersonOnDay(personId, key, "24x72")) return;
    placePersonInShift(key, "24x72", personId);
  });

  while (day["24x72"].length < 2) {
    const person = chooseBalancedCandidate(key, "24x72", monthKeys);
    if (!person) {
      day["24x72"].push(EMPTY_SLOT_ID);
      continue;
    }
    placePersonInShift(key, "24x72", person.id);
  }

  return day["24x72"];
}

function fillCommercialByAvailability(monthKeys) {
  clearNonFixedShift(monthKeys, "Comercial");
  monthKeys.forEach((key) => {
    if (!isBusinessWorkday(key)) return;
    const day = getAssignments(key);
    state.people
      .filter((person) => isCommercialRegime(getPersonShiftForDate(person, key)))
      .filter((person) => !getPeopleInDay(key).includes(person.id))
      .filter((person) => !isUnavailableForAssignment(person.id, key, "Comercial"))
      .filter((person) => !hasFixedAssignmentInDay(person.id, key))
      .filter((person) => respectsRestAround(person.id, key, "Comercial"))
      .forEach((person) => {
        day.Comercial.push(person.id);
      });
  });
}

function placeMissingPersonInOwnRegime(person, monthKeys) {
  const personShift = getPersonShift(person);
  const targetShift = isCommercialRegime(personShift) ? "Comercial" : personShift;

  if (targetShift === "24x72") {
    const placements = monthKeys
      .filter((key) => canUsePersonOnDay(person.id, key, "24x72"))
      .flatMap((key) => {
        const day = getAssignments(key);
        if (day["24x72"].length < 2) return [{ key, slotIndex: day["24x72"].length, append: true }];
        return day["24x72"]
          .map((personId, slotIndex) => ({ personId, slotIndex }))
          .filter(({ personId }) => !isFixedAssignment(key, "24x72", personId))
          .filter(({ personId }) => !isRequiredPlantonista(findPerson(personId), monthKeys) || countMonthTotalAssignments(personId, monthKeys) > 1)
          .map(({ slotIndex }) => ({ key, slotIndex, append: false }));
      })
      .map((placement) => ({
        ...placement,
        balance: restBalanceForAssignment(person.id, placement.key),
      }))
      .sort((a, b) => Math.abs(a.balance) - Math.abs(b.balance) || (a.balance < b.balance ? -1 : 1));

    const placement = placements[0];
    if (!placement) return false;
    if (placement.append) appendPersonIn24Slot(placement.key, person.id);
    else placePersonIn24Slot(placement.key, placement.slotIndex, person.id);
    return true;
  }

  const candidateKeys = monthKeys.filter((key) => {
    if (targetShift === "Comercial" && !isBusinessWorkday(key)) return false;
    return canUsePersonOnDay(person.id, key, targetShift);
  });
  if (!candidateKeys.length) return false;

  const bestKey = candidateKeys
    .map((key) => ({
      key,
      balance: restBalanceForAssignment(person.id, key),
    }))
    .sort((a, b) => Math.abs(a.balance) - Math.abs(b.balance) || (a.balance < b.balance ? -1 : 1))[0].key;

  placePersonInShift(bestKey, targetShift, person.id);
  return true;
}

function ensureEveryAvailablePersonWorks(monthKeys) {
  state.people.forEach((person) => {
    if (!monthKeys.some((key) => !isUnavailableForAssignment(person.id, key, scheduleColumnForRegime(getPersonShiftForDate(person, key))))) return;
    if (countMonthTotalAssignments(person.id, monthKeys) > 0) return;
    placeMissingPersonInOwnRegime(person, monthKeys);
  });
}

function autoFillOptimized() {
  const monthKeys = getMonthKeys();
  monthKeys.forEach((key) => {
    SHIFT_TYPES.forEach((shift) => keepOnlyFixedAssignments(key, shift));
  });

  const cycle = getHistorical24PairCycle(monthKeys);
  let cursor = cycle.startIndex || 0;
  monthKeys.forEach((key) => {
    const preferredPair = cycle.pairs[cursor] || [];
    const placedPair = fill24DayWithPreferredPair(key, preferredPair, monthKeys);
    const placedSignature = placedPair.length === 2 ? pairSignature(placedPair) : null;
    const matchedIndex = placedSignature ? cycle.pairs.findIndex((pair) => pairSignature(pair) === placedSignature) : -1;
    if (matchedIndex >= 0) {
      cursor = (matchedIndex + 1) % cycle.pairs.length;
    } else if (cycle.pairs.length) {
      cursor = (cursor + 1) % cycle.pairs.length;
    }
  });

  optimize12x36Pattern(monthKeys);
  fillCommercialByAvailability(monthKeys);
  ensureEveryAvailablePersonWorks(monthKeys);
  saveState();
  renderAll();
}

function firstAvailableKeyNextMonth(person) {
  const nextMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1);
  const nextMonthKeys = Array.from({ length: daysInMonth(nextMonth) }, (_, index) => {
    const day = new Date(nextMonth.getFullYear(), nextMonth.getMonth(), index + 1);
    return dateKey(day);
  });
  const personShift = getPersonShift(person, monthKey(nextMonth));
  return nextMonthKeys.find((key) => {
    if (isUnavailableForAssignment(person.id, key, scheduleColumnForRegime(personShift))) return false;
    return !isCommercialRegime(personShift) || isBusinessWorkday(key);
  }) || null;
}

function validateCurrentSchedule() {
  const monthKeys = getMonthKeys();
  const currentMonthKey = monthKey();
  const current12x36People = peopleIn12x36Month(currentMonthKey);
  const repeated12x36 = current12x36People
    .map((person) => ({ person, previousKey: previous12x36Month(person.id, currentMonthKey) }))
    .filter(({ previousKey }) => previousKey);
  const vacationEveConflicts = monthKeys.flatMap((key) => {
    return getAssignments(key)["24x72"]
      .filter((personId) => !isEmptySlot(personId) && isDayBeforeVacation(personId, key))
      .map((personId) => ({ person: findPerson(personId), key }));
  }).filter(({ person }) => person);
  const vacationRuleProblems = state.restrictions
    .filter((restriction) => isVacationRestriction(restriction))
    .filter((restriction) => restriction.start >= monthKeys[0] && restriction.start <= monthKeys[monthKeys.length - 1])
    .flatMap((restriction) => {
      const person = findPerson(restriction.personId);
      return vacationRuleIssues(restriction, restriction.id).map((issue) => `• ${person?.name || "Pessoa"}: ${issue.message}`);
    });
  const positiveIndexes = monthKeys.flatMap((key) => {
    const day = getAssignments(key);
    return SHIFT_TYPES.flatMap((shift) => day[shift]
      .filter((personId) => !isEmptySlot(personId))
      .map((personId) => ({ person: findPerson(personId), key, index: restBalanceForAssignment(personId, key) })))
      .filter(({ person, index }) => person && index >= 1);
  }).sort((a, b) => b.index - a.index || a.key.localeCompare(b.key) || a.person.name.localeCompare(b.person.name));

  const missingPeople = state.people
    .filter((person) => monthKeys.some((key) => !isUnavailableForAssignment(person.id, key, scheduleColumnForRegime(getPersonShiftForDate(person, key)))))
    .filter((person) => countMonthTotalAssignments(person.id, monthKeys) === 0)
    .map((person) => {
      const nextKey = firstAvailableKeyNextMonth(person);
      const projectedIndex = nextKey === null
        ? null
        : calculateCumulativeBalanceToDate(person.id, nextKey) + restBalanceForAssignment(person.id, nextKey);
      return { person, projectedIndex };
    })
    .sort((a, b) => a.person.name.localeCompare(b.person.name));

  const sections = [];
  if (!current12x36People.length) {
    sections.push("Planejamento 12x36: nenhum plantonista definido para este mês.");
  } else if (repeated12x36.length) {
    sections.push(`Rodízio 12x36 repetido em meses consecutivos:\n${repeated12x36
      .map(({ person, previousKey }) => `• ${person.name}: ${formattedMonth(previousKey)} e ${formattedMonth(currentMonthKey)}`)
      .join("\n")}`);
  } else {
    sections.push("Rodízio 12x36: nenhuma repetição em relação ao mês anterior.");
  }
  if (vacationEveConflicts.length) {
    sections.push(`Escalas 24x72 na véspera das férias:\n${vacationEveConflicts.map(({ person, key }) => `• ${person.name}: ${formatDate(key)}`).join("\n")}`);
  } else {
    sections.push("Escalas 24x72 na véspera das férias: nenhuma.");
  }
  if (vacationRuleProblems.length) {
    sections.push(`Alertas nas férias iniciadas neste mês:\n${[...new Set(vacationRuleProblems)].join("\n")}`);
  } else {
    sections.push("Alertas legais nas férias iniciadas neste mês: nenhum.");
  }
  if (positiveIndexes.length) {
    sections.push(`Índice +1 ou superior:\n${positiveIndexes.map(({ person, key, index }) => `• ${person.name}: ${restBalanceLabel(index)} em ${formatDate(key)}`).join("\n")}`);
  } else {
    sections.push("Índice +1 ou superior: ninguém.");
  }
  if (missingPeople.length) {
    sections.push(`Possíveis esquecimentos (sem nenhuma escala no mês):\n${missingPeople.map(({ person, projectedIndex }) => {
      const projection = projectedIndex === null ? "sem dia disponível no próximo mês" : `projeção no próximo mês: ${restBalanceLabel(projectedIndex)}`;
      return `• ${person.name} (${projection})`;
    }).join("\n")}`);
  } else {
    sections.push("Possíveis esquecimentos: ninguém ficou sem escala no mês.");
  }
  alert(sections.join("\n\n"));
}

function completionCandidate(person, key, shift) {
  if (!canUsePersonOnDay(person.id, key, shift)) return null;
  if (shift === "24x72" && isDayBeforeVacation(person.id, key)) return null;
  if (shift === "Comercial" && !isBusinessWorkday(key)) return null;
  const balance = restBalanceForAssignment(person.id, key);
  if (balance > 0) return null;

  // Check the actual card index, including suspended days, not the permissive
  // rest check used for manual adjustments after a restriction.
  const next = nextAssignmentAfter(person.id, key);
  const oldNextBalance = next ? restBalanceForAssignment(person.id, next.key) : 0;
  const day = getAssignments(key);
  const original = day[shift];
  let nextBalance = 0;
  try {
    day[shift] = [...original, person.id];
    if (next) nextBalance = restBalanceForAssignment(person.id, next.key);
  } finally {
    day[shift] = original;
  }
  if (nextBalance > 0) return null;
  const savedRest = next
    ? Math.max(0, -oldNextBalance) - Math.max(0, -balance) - Math.max(0, -nextBalance)
    : Math.max(0, -balance);
  return { person, balance, savedRest };
}

function completeCurrentSchedule() {
  const monthKeys = getMonthKeys();
  const before = JSON.stringify(monthKeys.map((key) => getAssignments(key)));
  const cycle = getHistorical24PairCycle(monthKeys);
  let cursor = cycle.startIndex || 0;

  monthKeys.forEach((key) => {
    const day = getAssignments(key);
    const preferredPair = cycle.pairs[cursor] || [];
    while (day["24x72"].length < 2) day["24x72"].push(EMPTY_SLOT_ID);
    for (let slot = 0; slot < Math.min(2, day["24x72"].length); slot += 1) {
      if (!isEmptySlot(day["24x72"][slot]) || isFixedAssignment(key, "24x72", EMPTY_SLOT_ID)) continue;
      const candidates = state.people
        .map((person) => completionCandidate(person, key, "24x72"))
        .filter(Boolean)
        .map((candidate) => ({
          ...candidate,
          count: countMonthTotalAssignments(candidate.person.id, monthKeys),
          preferred: preferredPair.includes(candidate.person.id),
        }))
        .sort((a, b) => Number(a.count > 0) - Number(b.count > 0)
          || b.savedRest - a.savedRest
          || Number(b.preferred) - Number(a.preferred)
          || a.count - b.count
          || a.person.name.localeCompare(b.person.name));
      if (candidates.length) day["24x72"][slot] = candidates[0].person.id;
    }
    if (cycle.pairs.length) cursor = (cursor + 1) % cycle.pairs.length;
  });

  // Existing shifts are anchors. Fill each person's earliest legal workdays
  // between them, without shifting the anchors or creating an early return.
  monthKeys.forEach((key) => {
    state.people.forEach((person) => {
      const shift = scheduleColumnForRegime(getPersonShiftForDate(person, key));
      if (shift === "24x72" || !completionCandidate(person, key, shift)) return;
      placePersonInShift(key, shift, person.id);
    });
  });

  const after = JSON.stringify(monthKeys.map((key) => getAssignments(key)));
  if (after !== before) {
    saveState();
    renderAll();
  }
  const emptyCount = monthKeys.reduce((total, key) => total + getAssignments(key)["24x72"].filter(isEmptySlot).length, 0);
  const positiveCount = monthKeys.reduce((total, key) => total + SHIFT_TYPES.reduce((count, shift) =>
    count + getAssignments(key)[shift].filter((id) => !isEmptySlot(id) && restBalanceForAssignment(id, key) > 0).length, 0), 0);
  const missing = state.people.filter((person) => countMonthTotalAssignments(person.id, monthKeys) === 0).map((person) => person.name);
  alert([
    after === before ? "Nenhuma inclusão segura disponível." : "Escala completada sem criar índices positivos e sem mover os cards existentes.",
    `Vagas 24h vazias: ${emptyCount}. Não foram forçados plantões sem descanso disponível.`,
    positiveCount ? `Atenção: ${positiveCount} card(s) já existente(s) com índice positivo foram preservados. Revise-os manualmente.` : "Nenhum card com índice positivo no mês.",
    missing.length ? `Sem plantão no mês (verifique restrições e vagas): ${missing.join(", ")}.` : "Todos da equipe têm plantão no mês.",
  ].join("\n\n"));
}

function calculateMonthBalance(personId, monthKeys) {
  return monthKeys.reduce((total, key) => {
    const day = getAssignments(key);
    if (!SHIFT_TYPES.some((shift) => day[shift].includes(personId))) return total;
    return total + restBalanceForAssignment(personId, key);
  }, 0);
}

function cloneDayAssignments(day) {
  return {
    "24x72": [...day["24x72"]],
    "12x36": [...day["12x36"]],
    Comercial: [...day.Comercial],
  };
}

function restoreDayAssignments(key, snapshot) {
  const day = getAssignments(key);
  SHIFT_TYPES.forEach((shift) => {
    day[shift] = [...snapshot[shift]];
  });
}

function placePersonIn24Slot(key, slotIndex, personId) {
  const day = getAssignments(key);
  SHIFT_TYPES.forEach((shift) => {
    if (shift !== "24x72") day[shift] = day[shift].filter((id) => id !== personId);
  });
  day["24x72"][slotIndex] = personId;
}

function appendPersonIn24Slot(key, personId) {
  const day = getAssignments(key);
  SHIFT_TYPES.forEach((shift) => {
    if (shift !== "24x72") day[shift] = day[shift].filter((id) => id !== personId);
  });
  if (!day["24x72"].includes(personId) && day["24x72"].length < 2) day["24x72"].push(personId);
}

function assignedShiftInDay(personId, key) {
  const day = getAssignments(key);
  return SHIFT_TYPES.find((shift) => day[shift].includes(personId)) || null;
}

function countMonthAssignments(personId, shift, monthKeys = getMonthKeys()) {
  return monthKeys.reduce((total, key) => {
    return total + (getAssignments(key)[shift].includes(personId) ? 1 : 0);
  }, 0);
}

function countMonthTotalAssignments(personId, monthKeys = getMonthKeys()) {
  return SHIFT_TYPES.reduce((total, shift) => total + countMonthAssignments(personId, shift, monthKeys), 0);
}

function isRequiredPlantonista(person, monthKeys = getMonthKeys()) {
  if (!person || isEmptySlot(person.id)) return false;
  const personShift = getPersonShift(person);
  if (!["24x72", "12x36"].includes(personShift)) return false;
  return monthKeys.some((key) => !isUnavailableForAssignment(person.id, key, scheduleColumnForRegime(personShift)));
}

function calculateMonthScore(monthKeys = getMonthKeys()) {
  let score = 0;
  const people24 = state.people.filter((person) => getPersonShift(person) === "24x72");
  const available24Total = people24.reduce((total, person) => {
    return total + monthKeys.filter((key) => !isUnavailableForAssignment(person.id, key, "24x72")).length;
  }, 0);
  const total24Slots = monthKeys.length * 2;

  monthKeys.forEach((key) => {
    const day = getAssignments(key);
    score += Math.pow(Math.max(0, 2 - day["24x72"].length), 2) * 10000;
    SHIFT_TYPES.forEach((shift) => {
      day[shift].forEach((personId) => {
        const balance = restBalanceForAssignment(personId, key);
        score += Math.pow(balance, 2) * 120 + Math.abs(balance) * 20;
      });
    });
  });
  state.people.forEach((person) => {
    const personShift = getPersonShift(person);
    const totalWork = SHIFT_TYPES.reduce((total, shift) => total + countMonthAssignments(person.id, shift, monthKeys), 0);
    const personColumn = scheduleColumnForRegime(personShift);
    const availableDays = monthKeys.filter((key) => !isUnavailableForAssignment(person.id, key, personColumn)).length;
    if (availableDays && !totalWork) score += 100000;

    if (personShift === "24x72" && available24Total) {
      const shifts24 = countMonthAssignments(person.id, "24x72", monthKeys);
      const expected24 = (total24Slots * availableDays) / available24Total;
      score += Math.pow(shifts24 - expected24, 2) * 25;
    }

    if (personShift === "12x36") {
      const shifts12 = countMonthAssignments(person.id, "12x36", monthKeys);
      const shifts24 = countMonthAssignments(person.id, "24x72", monthKeys);
      const expectedWork = Math.max(1, Math.floor(availableDays / 2));
      score += shifts12 === 0 ? 50000 : 2000 / shifts12;
      score += Math.pow(shifts12 + shifts24 - expectedWork, 2) * 6;
    }
    if (personShift === "Comercial") {
      const shiftsBusiness = countMonthAssignments(person.id, "Comercial", monthKeys);
      const expectedBusiness = monthKeys.filter((key) => isBusinessWorkday(key) && !isUnavailableForAssignment(person.id, key, "Comercial")).length;
      score += shiftsBusiness === 0 && expectedBusiness ? 50000 : 0;
      score += Math.pow(shiftsBusiness - expectedBusiness, 2) * 3;
    }
    const balance = calculateMonthBalance(person.id, monthKeys);
    score += Math.pow(balance, 2) + Math.abs(balance) * 0.01;
  });
  return score;
}

function uncoveredPlantonists(monthKeys = getMonthKeys()) {
  return state.people.filter((person) => {
    return isRequiredPlantonista(person, monthKeys) && countMonthTotalAssignments(person.id, monthKeys) === 0;
  });
}

function repairMissingBaseRegimes(monthKeys = getMonthKeys()) {
  state.people.forEach((person) => {
    const personShift = getPersonShift(person);
    if (personShift === "12x36" && countMonthAssignments(person.id, "12x36", monthKeys) === 0) {
      monthKeys.forEach((key, index) => {
        const personIndex = state.people.filter((item) => getPersonShift(item) === "12x36").findIndex((item) => item.id === person.id);
        const shouldWork = (index + personIndex) % 2 === 0;
        const day = getAssignments(key);
        if (shouldWork && !getPeopleInDay(key).includes(person.id) && !isUnavailableForAssignment(person.id, key, "12x36") && respectsRestAround(person.id, key, "12x36")) {
          day["12x36"].push(person.id);
        }
      });
    }

    if (personShift === "Comercial" && countMonthAssignments(person.id, "Comercial", monthKeys) === 0) {
      monthKeys.forEach((key) => {
        const day = getAssignments(key);
        if (isBusinessWorkday(key) && !getPeopleInDay(key).includes(person.id) && !isUnavailableForAssignment(person.id, key, "Comercial") && respectsRestAround(person.id, key, "Comercial")) {
          day.Comercial.push(person.id);
        }
      });
    }
  });
}

function cloneMonthAssignments(monthKeys) {
  return Object.fromEntries(monthKeys.map((key) => [key, cloneDayAssignments(getAssignments(key))]));
}

function restoreMonthAssignments(snapshot) {
  Object.entries(snapshot).forEach(([key, day]) => restoreDayAssignments(key, day));
}

function clearNonFixedShift(monthKeys, shift) {
  monthKeys.forEach((key) => {
    const day = getAssignments(key);
    day[shift] = day[shift].filter((personId) => isFixedAssignment(key, shift, personId));
  });
}

function isHardValidDay(key) {
  const day = getAssignments(key);
  const seen = new Set();
  if (day["24x72"].length > 2) return false;
  for (const shift of SHIFT_TYPES) {
    for (const personId of day[shift]) {
      const person = findPerson(personId);
      if (!person || isUnavailableForAssignment(personId, key, shift)) return false;
      if (!isEmptySlot(personId) && seen.has(personId)) return false;
      if (getPersonShiftForDate(person, key) === "Comercial Fixo" && shift !== "Comercial") return false;
      if (!isEmptySlot(personId)) seen.add(personId);
    }
  }
  return true;
}

function isHardValidMonth(monthKeys) {
  return monthKeys.every((key) => isHardValidDay(key));
}

function moveKey(move) {
  if (move.type === "replace") return `${move.type}|${move.key}|${move.slotIndex}|${move.personInId}`;
  return `${move.type}|${move.slotA.key}|${move.slotA.slotIndex}|${move.slotB.key}|${move.slotB.slotIndex}`;
}

function applyOptimizationMove(move) {
  if (move.type === "replace") {
    placePersonIn24Slot(move.key, move.slotIndex, move.personInId);
    return;
  }

  const dayA = getAssignments(move.slotA.key);
  const dayB = getAssignments(move.slotB.key);
  dayA[move.slotA.shift][move.slotA.slotIndex] = move.slotB.personId;
  dayB[move.slotB.shift][move.slotB.slotIndex] = move.slotA.personId;
}

function generateOptimizationMoves(monthKeys) {
  const moves = [];
  const slots = monthKeys.flatMap((key) => {
    const day = getAssignments(key);
    return day["24x72"].map((personId, slotIndex) => ({ key, shift: "24x72", slotIndex, personId }));
  });

  monthKeys.forEach((key) => {
    const day = getAssignments(key);
    day["24x72"].forEach((personOutId, slotIndex) => {
      if (isFixedAssignment(key, "24x72", personOutId)) return;

      state.people
        .filter((person) => person.id !== personOutId)
        .filter((person) => !day["24x72"].includes(person.id))
        .filter((person) => getPersonShift(person) !== "Comercial Fixo")
        .filter((person) => !isUnavailableForAssignment(person.id, key, "24x72"))
        .filter((person) => !hasFixedAssignmentInDay(person.id, key))
        .filter((person) => {
          const sourceShift = assignedShiftInDay(person.id, key);
          if (!sourceShift || sourceShift === "24x72") return true;
          return countMonthAssignments(person.id, sourceShift, monthKeys) > 1;
        })
        .forEach((personIn) => {
          moves.push({ type: "replace", key, slotIndex, personInId: personIn.id });
        });
    });
  });

  slots.forEach((slotA, indexA) => {
    if (isFixedAssignment(slotA.key, slotA.shift, slotA.personId)) return;
    if (getPersonShift(findPerson(slotA.personId)) === "Comercial Fixo") return;

    slots.slice(indexA + 1).forEach((slotB) => {
      if (slotA.key === slotB.key) return;
      if (isFixedAssignment(slotB.key, slotB.shift, slotB.personId)) return;
      if (getPersonShift(findPerson(slotB.personId)) === "Comercial Fixo") return;
      if (isUnavailableForAssignment(slotA.personId, slotB.key, "24x72") || isUnavailableForAssignment(slotB.personId, slotA.key, "24x72")) return;
      if (hasFixedAssignmentInDay(slotA.personId, slotB.key) || hasFixedAssignmentInDay(slotB.personId, slotA.key)) return;
      moves.push({ type: "swap", slotA, slotB });
    });
  });

  const seen = new Set();
  return moves.filter((move) => {
    const key = moveKey(move);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function scoreMove(move, monthKeys) {
  const snapshot = cloneMonthAssignments(monthKeys);
  applyOptimizationMove(move);
  const score = isHardValidMonth(monthKeys) ? calculateMonthScore(monthKeys) : Infinity;
  restoreMonthAssignments(snapshot);
  return score;
}

function rankedOptimizationMoves(monthKeys) {
  return generateOptimizationMoves(monthKeys)
    .map((move) => ({ move, score: scoreMove(move, monthKeys) }))
    .filter((item) => Number.isFinite(item.score))
    .sort((a, b) => a.score - b.score);
}

function findBestLookahead(monthKeys, currentScore) {
  const snapshot = cloneMonthAssignments(monthKeys);
  let best = null;
  const firstMoves = rankedOptimizationMoves(monthKeys).slice(0, 12);

  firstMoves.forEach((first) => {
    restoreMonthAssignments(snapshot);
    applyOptimizationMove(first.move);
    const secondMoves = rankedOptimizationMoves(monthKeys).slice(0, 12);

    secondMoves.forEach((second) => {
      restoreMonthAssignments(snapshot);
      applyOptimizationMove(first.move);
      applyOptimizationMove(second.move);
      if (!isHardValidMonth(monthKeys)) return;
      const score = calculateMonthScore(monthKeys);
      if (score + 0.0001 < currentScore && (!best || score < best.score)) {
        best = { moves: [first.move, second.move], score };
      }
    });
  });

  restoreMonthAssignments(snapshot);
  return best;
}

function lastAssignmentsBeforeMonth(monthKeys) {
  const firstKey = monthKeys[0];
  return Object.fromEntries(
    state.people.map((person) => {
      return [person.id, lastAssignmentBefore(person.id, firstKey)];
    }),
  );
}

function fixedPeopleInDay(key, targetShift = null) {
  const day = getAssignments(key);
  return SHIFT_TYPES.flatMap((shift) => {
    if (targetShift && shift === targetShift) return [];
    return day[shift].filter((personId) => isFixedAssignment(key, shift, personId));
  });
}

function balanceFromPrevious(personId, previous, key) {
  if (!previous) return 0;
  const sourceShift = sourceRestShift(personId, previous);
  const expectedGapDays = REST_HOURS[sourceShift] / 24;
  const actualGapDays = isCommercialRegime(sourceShift)
    ? commercialEffectiveDayDistance(personId, previous.key, key)
    : effectiveDayDistance(personId, previous.key, key);
  return expectedGapDays - actualGapDays;
}

function beamPersonDayScore(personId, previous, key) {
  if (isEmptySlot(personId)) return 2600;
  const balance = balanceFromPrevious(personId, previous, key);
  const personShift = getPersonShiftForDateById(personId, key);
  const remapPenalty = personShift === "24x72" ? 0 : personShift === "12x36" ? 18 : 35;
  return Math.pow(balance, 2) * 140 + Math.abs(balance) * 22 + remapPenalty;
}

function complete24PairsForDay(key) {
  const fixed24 = getAssignments(key)["24x72"].filter((personId) => isFixedAssignment(key, "24x72", personId));
  if (fixed24.length > 2) return [];
  const blocked = new Set(fixedPeopleInDay(key, "24x72"));
  const candidates = state.people
    .filter((person) => !fixed24.includes(person.id))
    .filter((person) => !blocked.has(person.id))
    .filter((person) => getPersonShiftForDate(person, key) !== "Comercial Fixo")
    .filter((person) => !isUnavailableForAssignment(person.id, key, "24x72"))
    .map((person) => person.id);
  const candidatesWithEmpty = fixed24.includes(EMPTY_SLOT_ID) ? candidates : [...candidates, EMPTY_SLOT_ID];

  if (fixed24.length === 2) return [fixed24];
  if (fixed24.length === 1) {
    if (!candidatesWithEmpty.length) return [[fixed24[0], EMPTY_SLOT_ID]];
    return candidatesWithEmpty.map((id) => [fixed24[0], id]);
  }
  if (!candidates.length) return [[EMPTY_SLOT_ID, EMPTY_SLOT_ID]];

  const pairs = [];
  for (let i = 0; i < candidatesWithEmpty.length; i += 1) {
    for (let j = i + 1; j < candidatesWithEmpty.length; j += 1) {
      pairs.push([candidatesWithEmpty[i], candidatesWithEmpty[j]]);
    }
  }
  return pairs;
}

function finalBeamScore(beam, monthKeys) {
  let score = beam.score;
  const people24 = state.people.filter((person) => getPersonShift(person) === "24x72");
  const available24Total = people24.reduce((total, person) => {
    return total + monthKeys.filter((key) => !isUnavailableForAssignment(person.id, key, "24x72")).length;
  }, 0);
  const total24Slots = monthKeys.length * 2;

  state.people.forEach((person) => {
    const availableDays = monthKeys.filter((key) => !isUnavailableForAssignment(person.id, key, "24x72")).length;
    const count24 = beam.counts[person.id] || 0;
    const personShift = getPersonShift(person);

    if (personShift === "24x72" && available24Total) {
      const expected = (total24Slots * availableDays) / available24Total;
      score += Math.pow(count24 - expected, 2) * 45;
      if (availableDays && count24 === 0) score += 80000;
    }

    if (personShift === "12x36") {
      score += Math.pow(count24, 2) * 12;
    }

    if (personShift === "Comercial") {
      score += Math.pow(count24, 2) * 25;
    }
  });
  const emptyCount = Object.values(beam.assignments).flat().filter((personId) => isEmptySlot(personId)).length;
  score += emptyCount * 2200;

  return score;
}

function build24x72WithBeam(monthKeys) {
  const beamWidth = 80;
  let beams = [
    {
      score: 0,
      assignments: {},
      counts: {},
      last: lastAssignmentsBeforeMonth(monthKeys),
    },
  ];

  monthKeys.forEach((key) => {
    const pairs = complete24PairsForDay(key);
    const nextBeams = [];

    beams.forEach((beam) => {
      pairs.forEach((pair) => {
        const nextLast = { ...beam.last };
        const nextCounts = { ...beam.counts };
        let score = beam.score;

        pair.forEach((personId) => {
          score += beamPersonDayScore(personId, nextLast[personId], key);
          if (!isEmptySlot(personId)) {
            nextLast[personId] = { key, shift: "24x72" };
            nextCounts[personId] = (nextCounts[personId] || 0) + 1;
          }
        });

        nextBeams.push({
          score,
          assignments: { ...beam.assignments, [key]: pair },
          counts: nextCounts,
          last: nextLast,
        });
      });
    });

    beams = nextBeams
      .sort((a, b) => a.score - b.score)
      .slice(0, beamWidth);
  });

  return beams.sort((a, b) => finalBeamScore(a, monthKeys) - finalBeamScore(b, monthKeys))[0] || null;
}

function pairCycleMatchIndex(pair, cyclePairs) {
  const signature = pairSignature(pair);
  return cyclePairs.findIndex((cyclePair) => pairSignature(cyclePair) === signature);
}

function samePairIgnoringOrder(pair, preferredPair) {
  return pair.length === 2 && preferredPair.length === 2 && pair.every((personId) => preferredPair.includes(personId));
}

function pairPreferenceScore(pair, preferredPair, cyclePairs, key) {
  if (pair.some((personId) => isEmptySlot(personId))) return 120000;
  if (preferredPair.length === 2 && pairSignature(pair) === pairSignature(preferredPair)) return 0;
  if (samePairIgnoringOrder(pair, preferredPair)) return 250;

  const preferredMatches = pair.filter((personId) => preferredPair.includes(personId)).length;
  if (preferredMatches === 1) return 1800;

  if (pairCycleMatchIndex(pair, cyclePairs) >= 0) return 900;
  if (cyclePairs.some((cyclePair) => samePairIgnoringOrder(pair, cyclePair))) return 1300;

  const base24Count = pair.filter((personId) => getPersonShiftForDateById(personId, key) === "24x72").length;
  return base24Count === 2 ? 2400 : 4200;
}

function completePersonDayScore(personId, previous, key) {
  if (isEmptySlot(personId)) return 90000;
  const balance = balanceFromPrevious(personId, previous, key);
  const personShift = getPersonShiftForDateById(personId, key);
  const regimePenalty = personShift === "24x72" ? 0 : personShift === "12x36" ? 4500 : 9000;
  const balancePenalty = Math.pow(balance, 2) * 2600 + Math.abs(balance) * 650;
  const earlyPenalty = balance > 0 ? 180 : 0;
  return balancePenalty + regimePenalty + earlyPenalty;
}

function completePairDayScore(pair, previousMap, key, preferredPair, cyclePairs) {
  let score = pairPreferenceScore(pair, preferredPair, cyclePairs, key);
  pair.forEach((personId) => {
    score += completePersonDayScore(personId, previousMap[personId], key);
  });
  return score;
}

function rankedCompletePairOptions(key, previousMap, preferredPair, cyclePairs) {
  return complete24PairsForDay(key)
    .map((pair) => ({
      pair,
      score: completePairDayScore(pair, previousMap, key, preferredPair, cyclePairs),
    }))
    .sort((a, b) => a.score - b.score)
    .slice(0, 80);
}

function finalCompleteBeamScore(beam, monthKeys, cyclePairs) {
  let score = beam.score;
  const people24 = state.people.filter((person) => getPersonShift(person) === "24x72");
  const available24Total = people24.reduce((total, person) => {
    return total + monthKeys.filter((key) => !isUnavailableForAssignment(person.id, key, "24x72")).length;
  }, 0);
  const total24Slots = monthKeys.length * 2;

  state.people.forEach((person) => {
    const availableDays = monthKeys.filter((key) => !isUnavailableForAssignment(person.id, key, "24x72")).length;
    if (!availableDays) return;
    const count24 = beam.counts[person.id] || 0;
    const personShift = getPersonShift(person);

    if (personShift === "24x72") {
      if (count24 === 0) score += 250000;
      if (available24Total) {
        const expected = (total24Slots * availableDays) / available24Total;
        score += Math.pow(count24 - expected, 2) * 180;
      }
    }

    if (personShift === "12x36") score += Math.pow(count24, 2) * 3500;
    if (personShift === "Comercial") score += Math.pow(count24, 2) * 6500;
    if (personShift === "Comercial Fixo" && count24) score += 500000;
  });

  const emptyCount = Object.values(beam.assignments).flat().filter((personId) => isEmptySlot(personId)).length;
  score += emptyCount * 180000;

  const usedCyclePairs = Object.values(beam.assignments).filter((pair) => pairCycleMatchIndex(pair, cyclePairs) >= 0).length;
  score -= usedCyclePairs * 80;

  return score;
}

function buildCompleteScored24x72(monthKeys) {
  const cycle = getHistorical24PairCycle(monthKeys);
  const cyclePairs = cycle.pairs.length ? cycle.pairs : fallback24Pairs(monthKeys);
  const beamWidth = 120;
  let beams = [
    {
      score: 0,
      assignments: {},
      counts: {},
      last: lastAssignmentsBeforeMonth(monthKeys),
      cursor: cycle.startIndex || 0,
    },
  ];

  monthKeys.forEach((key) => {
    const nextBeams = [];
    beams.forEach((beam) => {
      const preferredPair = cyclePairs[beam.cursor] || [];
      rankedCompletePairOptions(key, beam.last, preferredPair, cyclePairs).forEach((option) => {
        const nextLast = { ...beam.last };
        const nextCounts = { ...beam.counts };
        option.pair.forEach((personId) => {
          if (!isEmptySlot(personId)) {
            nextLast[personId] = { key, shift: "24x72" };
            nextCounts[personId] = (nextCounts[personId] || 0) + 1;
          }
        });

        const matchedIndex = pairCycleMatchIndex(option.pair, cyclePairs);
        const nextCursor = cyclePairs.length ? (matchedIndex >= 0 ? matchedIndex + 1 : beam.cursor + 1) % cyclePairs.length : 0;
        nextBeams.push({
          score: beam.score + option.score,
          assignments: { ...beam.assignments, [key]: option.pair },
          counts: nextCounts,
          last: nextLast,
          cursor: nextCursor,
        });
      });
    });

    beams = nextBeams
      .sort((a, b) => a.score - b.score)
      .slice(0, beamWidth);
  });

  return beams.sort((a, b) => finalCompleteBeamScore(a, monthKeys, cyclePairs) - finalCompleteBeamScore(b, monthKeys, cyclePairs))[0] || null;
}

function findBestCoveragePlacement(person, monthKeys) {
  const snapshot = cloneMonthAssignments(monthKeys);
  let best = null;

  monthKeys.forEach((key) => {
    if (isUnavailableForAssignment(person.id, key, "24x72") || hasFixedAssignmentInDay(person.id, key)) return;
    const day = getAssignments(key);
    const indexes = day["24x72"].length < 2 ? [day["24x72"].length] : [0, 1];

    indexes.forEach((slotIndex) => {
      const currentPersonId = day["24x72"][slotIndex];
      if (currentPersonId && isFixedAssignment(key, "24x72", currentPersonId)) return;
      if (currentPersonId && !isEmptySlot(currentPersonId)) {
        const currentPerson = findPerson(currentPersonId);
        if (currentPerson && isRequiredPlantonista(currentPerson, monthKeys) && countMonthTotalAssignments(currentPersonId, monthKeys) <= 1) return;
      }

      restoreMonthAssignments(snapshot);
      const shouldAppend = slotIndex >= getAssignments(key)["24x72"].length;
      if (shouldAppend) {
        appendPersonIn24Slot(key, person.id);
      } else {
        placePersonIn24Slot(key, slotIndex, person.id);
      }
      if (!isHardValidMonth(monthKeys)) return;
      const score = calculateMonthScore(monthKeys) + uncoveredPlantonists(monthKeys).length * 100000;
      if (!best || score < best.score) best = { key, slotIndex, append: shouldAppend, score };
    });
  });

  restoreMonthAssignments(snapshot);
  return best;
}

function ensureAllPlantonistsCovered(monthKeys = getMonthKeys()) {
  let fixed = 0;
  let missing = uncoveredPlantonists(monthKeys);
  while (missing.length && fixed < state.people.length) {
    const person = missing[0];
    const placement = findBestCoveragePlacement(person, monthKeys);
    if (!placement) break;
    if (placement.append) {
      appendPersonIn24Slot(placement.key, person.id);
    } else {
      placePersonIn24Slot(placement.key, placement.slotIndex, person.id);
    }
    fixed += 1;
    missing = uncoveredPlantonists(monthKeys);
  }
  return uncoveredPlantonists(monthKeys);
}

function place12x36Pattern(people12, phases, monthKeys) {
  clearNonFixedShift(monthKeys, "12x36");
  people12.forEach((person, personIndex) => {
    const phase = phases[personIndex];
    monthKeys.forEach((key, dayIndex) => {
      if ((dayIndex + phase) % 2 !== 0) return;
      const day = getAssignments(key);
      if (day["12x36"].includes(person.id)) return;
      if (getPeopleInDay(key).includes(person.id)) return;
      if (isUnavailableForAssignment(person.id, key, "12x36") || hasFixedAssignmentInDay(person.id, key)) return;
      day["12x36"].push(person.id);
    });
  });
}

function score12x36Pattern(people12, monthKeys) {
  let score = 0;
  monthKeys.forEach((key) => {
    const day = getAssignments(key);
    if (people12.length > 1 && day["12x36"].length > 1) score += Math.pow(day["12x36"].length - 1, 2) * 35;
    day["12x36"].forEach((personId) => {
      const balance = restBalanceForAssignment(personId, key);
      score += Math.pow(balance, 2) * 900 + Math.abs(balance) * 120;
    });
  });

  people12.forEach((person) => {
    const availableDays = monthKeys.filter((key) => !isUnavailableForAssignment(person.id, key, "12x36")).length;
    const expectedWork = Math.max(1, Math.floor(availableDays / 2));
    const totalWork = countMonthAssignments(person.id, "12x36", monthKeys) + countMonthAssignments(person.id, "24x72", monthKeys);
    if (availableDays && totalWork === 0) score += 100000;
    score += Math.pow(totalWork - expectedWork, 2) * 40;
  });

  return score;
}

function optimize12x36Pattern(monthKeys = getMonthKeys()) {
  const people12 = state.people.filter((person) => getPersonShift(person) === "12x36");
  if (!people12.length) return;

  const snapshot = cloneMonthAssignments(monthKeys);
  let best = null;
  const combinations = Math.pow(2, Math.min(people12.length, 12));

  for (let mask = 0; mask < combinations; mask += 1) {
    const phases = people12.map((_, index) => (mask >> (index % 12)) & 1);
    restoreMonthAssignments(snapshot);
    place12x36Pattern(people12, phases, monthKeys);
    const score = score12x36Pattern(people12, monthKeys);
    if (!best || score < best.score) best = { phases, score };
  }

  restoreMonthAssignments(snapshot);
  if (best) place12x36Pattern(people12, best.phases, monthKeys);
}

function refineScheduleWithLocalSearch() {
  const monthKeys = getMonthKeys();
  getMonthKeys().forEach((key) => {
    SHIFT_TYPES.forEach((shift) => keepOnlyFixedAssignments(key, shift));
  });
  const best = build24x72WithBeam(monthKeys);
  if (!best) {
    alert("Não encontrei uma combinação viável para preencher o 24x72 com as restrições atuais.");
    return;
  }

  monthKeys.forEach((key) => {
    const day = getAssignments(key);
    day["24x72"] = best.assignments[key] || [];
    day["24x72"].forEach((personId) => {
      day["12x36"] = day["12x36"].filter((id) => id !== personId);
      day.Comercial = day.Comercial.filter((id) => id !== personId);
    });
  });
  autoFillBaseRegimes();
  optimize12x36Pattern(monthKeys);
  repairMissingBaseRegimes(monthKeys);
  saveState();
  renderAll();
  alert("Equilíbrio global concluído com geração por busca rápida.");
}

function autoFillCompleteCoverage() {
  const monthKeys = getMonthKeys();
  monthKeys.forEach((key) => {
    SHIFT_TYPES.forEach((shift) => keepOnlyFixedAssignments(key, shift));
  });

  const best = buildCompleteScored24x72(monthKeys);
  if (!best) {
    alert("Não encontrei uma combinação viável para preencher o 24x72 com as restrições atuais.");
    return;
  }

  monthKeys.forEach((key) => {
    const day = getAssignments(key);
    day["24x72"] = best.assignments[key] || [];
    day["24x72"].forEach((personId) => {
      day["12x36"] = day["12x36"].filter((id) => id !== personId);
      day.Comercial = day.Comercial.filter((id) => id !== personId);
    });
  });

  optimize12x36Pattern(monthKeys);
  fillCommercialByAvailability(monthKeys);
  ensureEveryAvailablePersonWorks(monthKeys);
  const stillMissing = state.people.filter((person) => {
    return monthKeys.some((key) => !isUnavailableForAssignment(person.id, key, scheduleColumnForRegime(getPersonShiftForDate(person, key)))) && countMonthTotalAssignments(person.id, monthKeys) === 0;
  });
  saveState();
  renderAll();
  if (stillMissing.length) {
    alert(`Preenchimento concluído, mas não consegui encaixar: ${stillMissing.map((person) => person.name).join(", ")}.`);
  } else {
    alert("Preenchimento inteligente completo concluído sem deixar plantonista fora do mês.");
  }
}

function chooseCandidate(key, targetShift, alreadyAssigned = []) {
  const candidates = state.people
    .filter((person) => !alreadyAssigned.includes(person.id))
    .filter((person) => !hasFixedAssignmentInDay(person.id, key))
    .filter((person) => getPersonShift(person) !== "Comercial Fixo" || targetShift === "Comercial")
    .filter((person) => !isUnavailableForAssignment(person.id, key, targetShift))
    .map((person) => {
      const rest = hoursSinceLastShift(person.id, key);
      const personShift = getPersonShift(person);
      const basePenalty = personShift === targetShift ? 0 : personShift === "12x36" ? 1 : 2;
      return {
        person,
        rest,
        basePenalty,
        shiftCount: countAssignmentsUntil(person.id, targetShift, key),
        respectsRest: respectsRestAround(person.id, key, targetShift),
      };
    })
    .sort((a, b) => {
      if (a.respectsRest !== b.respectsRest) return a.respectsRest ? -1 : 1;
      if (!a.respectsRest && a.rest !== b.rest) return b.rest - a.rest;
      return a.basePenalty - b.basePenalty || a.shiftCount - b.shiftCount || b.rest - a.rest || a.person.name.localeCompare(b.person.name);
    });
  return candidates[0]?.person || (targetShift === "24x72" ? findPerson(EMPTY_SLOT_ID) : null);
}

function autoFillBaseRegimes() {
  getMonthKeys().forEach((key) => {
    keepOnlyFixedAssignments(key, "12x36");
    keepOnlyFixedAssignments(key, "Comercial");
  });

  getMonthKeys().forEach((key, index) => {
    const date = new Date(`${key}T12:00:00`);
    const day = getAssignments(key);

    state.people
      .filter((person) => getPersonShift(person) === "12x36")
      .forEach((person, personIndex) => {
        const shouldWork = (index + personIndex) % 2 === 0;
        if (shouldWork && !getPeopleInDay(key).includes(person.id) && !isUnavailableForAssignment(person.id, key, "12x36") && respectsRestAround(person.id, key, "12x36")) {
          day["12x36"].push(person.id);
        }
      });

    if (isBusinessWorkday(key)) {
      state.people
        .filter((person) => ["Comercial", "Comercial Fixo"].includes(getPersonShift(person)))
        .forEach((person) => {
          if (!getPeopleInDay(key).includes(person.id) && !isUnavailableForAssignment(person.id, key, "Comercial") && respectsRestAround(person.id, key, "Comercial")) {
            day.Comercial.push(person.id);
          }
        });
    }
  });
}

function autoFill24x72() {
  getMonthKeys().forEach((key) => {
    SHIFT_TYPES.forEach((shift) => keepOnlyFixedAssignments(key, shift));
  });
  getMonthKeys().forEach((key) => {
    const day = getAssignments(key);
    day["24x72"] = day["24x72"].filter((id) => findPerson(id) && !isUnavailableForAssignment(id, key, "24x72")).slice(0, 2);
    while (day["24x72"].length < 2) {
      const person = chooseCandidate(key, "24x72", day["24x72"]);
      if (!person) break;
      if (isEmptySlot(person.id)) {
        day["24x72"].push(person.id);
        continue;
      }
      removePersonFromDay(person.id, key);
      day["24x72"].push(person.id);
    }
  });
  autoFillBaseRegimes();
  saveState();
  renderAll();
}

function clearCurrentMonth() {
  if (!confirm("Limpar toda a escala deste mês?")) return;
  getMonthKeys().forEach((key) => {
    const day = getAssignments(key);
    SHIFT_TYPES.forEach((shift) => {
      day[shift].forEach((personId) => clearFixedAssignment(key, shift, personId));
      day[shift] = [];
    });
    Object.keys(state.fixedAssignments || {})
      .filter((item) => item.startsWith(`${key}|`))
      .forEach((item) => delete state.fixedAssignments[item]);
  });
  saveState();
  renderAll();
}

function exportBackup() {
  const payload = {
    app: "Escala EVR",
    exportedAt: new Date().toISOString(),
    version: 1,
    state,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = `escala-evr-backup-${monthKey(new Date())}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function csvPersonName(personId) {
  if (!personId || isEmptySlot(personId)) return "";
  return formatNameForCsv(findPerson(personId)?.name || "");
}

function formatNameForCsv(name) {
  return String(name || "")
    .toLocaleLowerCase("pt-BR")
    .replace(/(^|\s|-|')(\p{L})/gu, (match, separator, letter) => `${separator}${letter.toLocaleUpperCase("pt-BR")}`);
}

function safeSpreadsheetText(value) {
  const raw = String(value ?? "");
  return /^\s*[=+@-]/.test(raw) || /^[\t\r\n]/.test(raw) ? `'${raw}` : raw;
}

function escapeCsvCell(value) {
  const text = safeSpreadsheetText(value);
  if (!/[;"\n\r]/.test(text)) return text;
  return `"${text.replace(/"/g, '""')}"`;
}

function uniqueAssignedPeople(personIds) {
  const seen = new Set();
  return personIds.filter((personId) => {
    if (!personId || isEmptySlot(personId) || seen.has(personId)) return false;
    seen.add(personId);
    return true;
  });
}

function buildStableCsvShiftPlan(monthKeys, shift, headerPrefix, minimumColumns = 0, peopleForDay = (key) => getAssignments(key)[shift], cellText = csvPersonName) {
  const firstSeen = new Map();
  const positionCounts = new Map();
  const occurrenceCounts = new Map();
  const conflicts = new Map();

  const ensurePerson = (personId, order) => {
    if (!firstSeen.has(personId)) firstSeen.set(personId, order);
    if (!positionCounts.has(personId)) positionCounts.set(personId, new Map());
    if (!conflicts.has(personId)) conflicts.set(personId, new Set());
  };

  monthKeys.forEach((key, dayIndex) => {
    const personIds = uniqueAssignedPeople(peopleForDay(key));
    personIds.forEach((personId, position) => {
      ensurePerson(personId, dayIndex * 100 + position);
      occurrenceCounts.set(personId, (occurrenceCounts.get(personId) || 0) + 1);
      const counts = positionCounts.get(personId);
      counts.set(position, (counts.get(position) || 0) + 1);
    });
    personIds.forEach((personId, index) => {
      personIds.slice(index + 1).forEach((otherId) => {
        conflicts.get(personId).add(otherId);
        conflicts.get(otherId).add(personId);
      });
    });
  });

  const peopleOrder = new Map(state.people.map((person, index) => [person.id, index]));
  const personIds = [...positionCounts.keys()].sort((a, b) => {
    const degreeDiff = (conflicts.get(b)?.size || 0) - (conflicts.get(a)?.size || 0);
    if (degreeDiff) return degreeDiff;
    const countDiff = (occurrenceCounts.get(b) || 0) - (occurrenceCounts.get(a) || 0);
    if (countDiff) return countDiff;
    const rosterDiff = (peopleOrder.get(a) ?? 9999) - (peopleOrder.get(b) ?? 9999);
    if (rosterDiff) return rosterDiff;
    return (firstSeen.get(a) || 0) - (firstSeen.get(b) || 0);
  });

  const columnByPerson = new Map();
  personIds.forEach((personId) => {
    const unavailable = new Set(
      [...(conflicts.get(personId) || [])]
        .map((otherId) => columnByPerson.get(otherId))
        .filter((column) => column !== undefined),
    );
    const preferredColumns = [...positionCounts.get(personId).entries()]
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .map(([position]) => position);
    let column = preferredColumns.find((position) => !unavailable.has(position));
    if (column === undefined) {
      column = 0;
      while (unavailable.has(column)) column += 1;
    }
    columnByPerson.set(personId, column);
  });

  const assignedColumns = [...columnByPerson.values()];
  const columnCount = Math.max(minimumColumns, assignedColumns.length ? Math.max(...assignedColumns) + 1 : 0);
  return {
    headers: Array.from({ length: columnCount }, (_, index) => `${headerPrefix} ${index + 1}`),
    cellsFor(key) {
      const cells = Array.from({ length: columnCount }, () => "");
      uniqueAssignedPeople(peopleForDay(key)).forEach((personId) => {
        const column = columnByPerson.get(personId);
        if (column !== undefined && column < cells.length) cells[column] = cellText(personId, key);
      });
      return cells;
    },
  };
}

function buildTwoColumnCsv24Plan(monthKeys) {
  const lastColumn = new Map();
  const rows = new Map();
  monthKeys.forEach((key) => {
    const people = uniqueAssignedPeople(getAssignments(key)["24x72"]);
    if (people.length > 2) {
      throw new Error(`Há mais de dois plantonistas de 24h em ${formatDate(key)}. Ajuste esse dia antes de exportar.`);
    }
    const cells = ["", ""];
    if (people.length === 1) {
      const column = lastColumn.get(people[0]) ?? 0;
      cells[column] = csvPersonName(people[0]);
      lastColumn.set(people[0], column);
    } else if (people.length === 2) {
      const cost = (flipped) => people.reduce((total, id, index) => {
        const column = flipped ? 1 - index : index;
        return total + (lastColumn.has(id) && lastColumn.get(id) !== column ? 1 : 0);
      }, 0);
      const flipped = cost(true) < cost(false);
      people.forEach((id, index) => {
        const column = flipped ? 1 - index : index;
        cells[column] = csvPersonName(id);
        lastColumn.set(id, column);
      });
    }
    rows.set(key, cells);
  });
  return { headers: ["24h 1", "24h 2"], cellsFor: (key) => rows.get(key) || ["", ""] };
}

function buildCsvRestrictionPlan(monthKeys) {
  const restrictionsForDay = (key) => state.restrictions.filter((item) => item.start <= key && item.end >= key);
  // A person keeps one lane for the month; overlapping records get separate lanes.
  const lanes = new Map();
  const entriesByDay = new Map();
  monthKeys.forEach((key) => {
    const counts = new Map();
    const entries = restrictionsForDay(key).map((item) => {
      const index = counts.get(item.personId) || 0;
      counts.set(item.personId, index + 1);
      const lane = `${item.personId}|${index}`;
      lanes.set(lane, item.personId);
      return { lane, item };
    });
    entriesByDay.set(key, entries);
  });
  return buildStableCsvShiftPlan(monthKeys, null, "Restrição", 0,
    (key) => entriesByDay.get(key).map((entry) => entry.lane),
    (lane, key) => {
      const item = entriesByDay.get(key).find((entry) => entry.lane === lane).item;
      const name = csvPersonName(lanes.get(lane)) || "Pessoa removida";
      return `${name}: ${item.type}${item.note ? ` - ${item.note}` : ""}`;
    });
}

function csvValidationIssues(monthKeys) {
  const errors = [];
  const warnings = [];
  monthKeys.forEach((key) => {
    const day = getAssignments(key);
    const seen = new Set();
    if (day["24x72"].length > 2) errors.push(`${formatDate(key)}: mais de dois cards de 24h.`);
    const covered = day["24x72"].filter((id) => !isEmptySlot(id)).length;
    if (covered < 2) warnings.push(`${formatDate(key)}: ${2 - covered} vaga(s) de 24h sem pessoa.`);
    SHIFT_TYPES.forEach((shift) => day[shift].forEach((id) => {
      if (isEmptySlot(id)) return;
      const person = findPerson(id);
      if (!person) {
        errors.push(`${formatDate(key)}: pessoa não cadastrada (${id}).`);
        return;
      }
      const prefix = `${formatDate(key)} - ${person.name}`;
      if (seen.has(id)) errors.push(`${prefix}: pessoa repetida no mesmo dia.`);
      seen.add(id);
      cardRuleIssues(person, key, shift).forEach((issue) => {
        (issue.category === "rotation-repeat" ? warnings : errors).push(`${prefix}: ${issue.message}`);
      });
      const balance = restBalanceForAssignment(id, key);
      if (balance > 0) {
        if (isRestrictionSuspendedRestBalance(id, key)) {
          warnings.push(`${prefix}: índice de descanso +${balance} após período de restrição (curso ou impedimento). Confira o retorno antes de exportar.`);
        } else {
          errors.push(`${prefix}: índice de descanso +${balance}.`);
        }
      }
      if (shift === "Comercial" && !isBusinessWorkday(key)) errors.push(`${prefix}: comercial em dia não útil.`);
    }));
  });
  state.people.filter((person) => countMonthTotalAssignments(person.id, monthKeys) === 0)
    .forEach((person) => warnings.push(`${person.name}: sem plantão no mês.`));
  state.restrictions.filter((restriction) => isVacationRestriction(restriction)
    && restriction.start <= monthKeys[monthKeys.length - 1] && restriction.end >= monthKeys[0])
    .forEach((restriction) => vacationRuleIssues(restriction, restriction.id).forEach((issue) =>
      warnings.push(`${findPerson(restriction.personId)?.name || "Pessoa"}: ${issue.message}`)));
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

async function exportMonthCsv(deliver = downloadValidatedMonthCsv) {
  if (scheduleActionBusy) return;
  scheduleActionBusy = true;
  if (els.exportCsv) els.exportCsv.disabled = true;
  if (els.copyExcel) els.copyExcel.disabled = true;
  const selectedKey = monthKey();
  try {
    await refreshCloudRestrictions();
    if (monthKey() !== selectedKey) {
      alert("O mês selecionado mudou durante a consulta. Clique novamente em exportar para validar o novo mês.");
      return;
    }
    const issues = csvValidationIssues(getMonthKeys());
    if (issues.errors.length) {
      alert(`Exportação bloqueada. Corrija os problemas abaixo:\n\n${issues.errors.join("\n")}`);
      return;
    }
    if (syncMeta.observedVersion !== syncMeta.version) issues.warnings.unshift("A versão da nuvem é diferente da versão local. A escala não foi baixada automaticamente; confira antes de usar esta cópia.");
    if (syncMeta.dirty) issues.warnings.unshift("Há alterações locais ainda não enviadas à nuvem. O CSV usará a escala deste aparelho.");
    if (issues.warnings.length && !confirm(`Pendências encontradas:\n\n${issues.warnings.join("\n")}\n\nExportar mesmo assim?`)) return;
    deliver();
  } catch (error) {
    const result = deliver === downloadValidatedMonthCsv ? "Nenhum CSV foi gerado." : "Nenhum dado foi copiado.";
    alert(`Não foi possível preparar a escala. ${result} ${error.message || error}`);
  } finally {
    scheduleActionBusy = false;
    if (els.exportCsv) els.exportCsv.disabled = false;
    if (els.copyExcel) els.copyExcel.disabled = false;
  }
}

function confirmExportVacationCheck() {
  const selectedMonthLabel = currentDate.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return confirm(
    `Antes de exportar a escala de ${selectedMonthLabel}, confira as férias do mês no SA3.\n\nDeseja continuar com a exportação?`,
  );
}

function spreadsheetDateCells(key) {
  const date = new Date(`${key}T12:00:00`);
  const label = (unit, format) => {
    const value = date.toLocaleDateString("pt-BR", { [unit]: format }).replace(".", "");
    return value[0].toLocaleUpperCase("pt-BR") + value.slice(1);
  };
  return [date.getFullYear(), label("month", "long"), date.getDate(), label("weekday", "short")];
}

function buildExcelClipboardRows(monthKeys) {
  const plan24 = buildTwoColumnCsv24Plan(monthKeys);
  const plan12 = buildStableCsvShiftPlan(monthKeys, "12x36", "12x36", 5);
  const commercial = buildStableCsvShiftPlan(monthKeys, "Comercial", "Comercial", 7);
  const restrictions = buildCsvRestrictionPlan(monthKeys);
  if (plan12.headers.length > 5 || commercial.headers.length > 7) {
    throw new Error("As alocações do mês ultrapassam as colunas disponíveis no modelo do Excel.");
  }
  return monthKeys.map((key) => [
    ...spreadsheetDateCells(key),       // B–E
    ...plan24.cellsFor(key), "",       // F–H
    ...plan12.cellsFor(key),           // I–M
    ...commercial.cellsFor(key),       // N–T
    ...restrictions.cellsFor(key),     // U em diante
  ]);
}

function formatExcelClipboard(rows) {
  return rows.map((row) => row.map((value) => {
    const text = safeSpreadsheetText(value).replace(/[\t\r\n]+/g, " ");
    return text.includes('"') ? `"${text.replace(/"/g, '""')}"` : text;
  }).join("\t")).join("\n");
}

function openExcelClipboard() {
  if (!confirmExportVacationCheck()) return;
  const rows = buildExcelClipboardRows(getMonthKeys());
  const text = document.getElementById("excel-copy-text");
  text.value = formatExcelClipboard(rows);
  document.getElementById("excel-copy-status").textContent = "";
  document.getElementById("excel-copy-dialog").showModal();
  text.focus();
  text.select();
}

function downloadValidatedMonthCsv() {
  if (!confirmExportVacationCheck()) return;
  const monthKeys = getMonthKeys();
  let plan24;
  try {
    plan24 = buildTwoColumnCsv24Plan(monthKeys);
  } catch (error) {
    alert(error.message);
    return;
  }
  const plan12 = buildStableCsvShiftPlan(monthKeys, "12x36", "12x36", 1);
  const planCommercial = buildStableCsvShiftPlan(monthKeys, "Comercial", "Comercial", 0);
  const planRestrictions = buildCsvRestrictionPlan(monthKeys);
  const headers = ["Ano", "Mês", "Dia", "Dia da semana", ...plan24.headers, ...plan12.headers, ...planCommercial.headers, ...planRestrictions.headers];
  const rows = monthKeys.map((key) => {
    return [...spreadsheetDateCells(key), ...plan24.cellsFor(key), ...plan12.cellsFor(key), ...planCommercial.cellsFor(key), ...planRestrictions.cellsFor(key)];
  });

  const csv = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(";")).join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = `escala-evr-${monthKey()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function importBackupFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const parsed = JSON.parse(reader.result);
      const incomingState = parsed.state || parsed;
      const restored = normalizeLoadedState(incomingState);
      if (!restored.people.length) {
        alert("Arquivo inválido: não encontrei equipe cadastrada no backup.");
        return;
      }
      if (!confirm("Carregar este backup vai substituir os dados atuais salvos neste navegador. Continuar?")) return;
      state = { ...restored, restrictions: state.restrictions, holidays: state.holidays };
      saveState();
      renderAll();
      alert("Backup carregado com sucesso.");
    } catch (error) {
      alert("Não consegui carregar este arquivo. Verifique se ele é um backup JSON da Escala EVR.");
    } finally {
      els.importFile.value = "";
    }
  });
  reader.readAsText(file);
}

function syncDateLabel(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function updateSyncStatus(message = null, tone = "") {
  if (!els.syncStatus) return;
  document.body.classList.toggle("sync-pending", syncMeta.dirty || !syncMeta.version);
  els.syncStatus.className = tone ? `sync-status ${tone}` : "sync-status";
  if (message) {
    els.syncStatus.textContent = message;
    return;
  }
  if (syncMeta.observedVersion != null && syncMeta.observedVersion !== syncMeta.version) {
    els.syncStatus.textContent = `Nuvem: versão v${syncMeta.observedVersion}; cópia local v${syncMeta.version}. Confira Baixar da nuvem.${syncMeta.dirty ? " Há alterações locais não enviadas." : ""}`;
    els.syncStatus.classList.add("dirty");
    return;
  }
  if (syncMeta.dirty) {
    els.syncStatus.textContent = `Nuvem: alterações locais${syncMeta.version ? ` (v${syncMeta.version})` : ""}`;
    els.syncStatus.classList.add("dirty");
    return;
  }
  if (syncMeta.version) {
    els.syncStatus.textContent = `Última transferência: v${syncMeta.version}${syncMeta.lastSyncedAt ? ` - ${syncDateLabel(syncMeta.lastSyncedAt)}` : ""}. Restrições são atualizadas separadamente.`;
    return;
  }
  els.syncStatus.textContent = "Nuvem: não sincronizado";
}

function setSyncBusy(isBusy) {
  [els.syncPull, els.syncPush].forEach((button) => {
    if (button) button.disabled = isBusy;
  });
}

function d1RequestHeaders() {
  if (!D1_ENDPOINT) return {};
  const code = sessionStorage.getItem(D1_SESSION_KEY);
  if (!code) throw new Error("Informe o código administrativo para enviar a escala.");
  return { Authorization: `Bearer ${code}` };
}

async function requestCloudState(action = "load") {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), D1_ENDPOINT ? 20000 : 10000);
  try {
    const response = await fetch(`${SYNC_ENDPOINT}?action=${D1_ENDPOINT ? `public-${action}` : "load"}&t=${Date.now()}`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    const data = await readCloudJson(response);
    if (!response.ok) throw new Error(data.error || `Erro HTTP ${response.status}`);
    if (!data.ok) throw new Error(data.error || "Resposta inválida da nuvem.");
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

async function readCloudJson(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch (error) {
    if (text.includes("accounts.google.com") || text.includes("signin")) {
      throw new Error("Apps Script pediu login. Reimplante o app como acesso: Qualquer pessoa.");
    }
    throw new Error("A nuvem não respondeu JSON válido.");
  }
}

function vacationMetadataMismatches(localState, cloudState) {
  const cloudRestrictions = new Map((cloudState?.restrictions || []).map((restriction) => [String(restriction.id), restriction]));
  return (localState?.restrictions || []).filter((restriction) => {
    if (!isVacationRestriction(restriction)) return false;
    const expectedPeriod = vacationPeriodNumber(restriction);
    const expectedYear = vacationCompetenceYear(restriction);
    if (!expectedPeriod && !expectedYear) return false;
    const cloudRestriction = cloudRestrictions.get(String(restriction.id));
    return (
      !cloudRestriction ||
      vacationPeriodNumber(cloudRestriction) !== expectedPeriod ||
      vacationCompetenceYear(cloudRestriction) !== expectedYear
    );
  });
}

function stateDateMismatches(localState, cloudState) {
  const assignmentRows = (source) =>
    Object.keys(source?.assignments || {})
      .sort()
      .flatMap((key) =>
        SHIFT_TYPES.flatMap((shift) =>
          (source.assignments[key]?.[shift] || []).map((personId, position) => `${key}|${shift}|${personId}|${position}`),
        ),
      );
  const localAssignmentRows = assignmentRows(localState);
  const cloudAssignmentRows = assignmentRows(cloudState);
  const mismatches = localAssignmentRows.length === cloudAssignmentRows.length && localAssignmentRows.every((row, index) => row === cloudAssignmentRows[index])
    ? []
    : ["escala"];

  const cloudFixed = cloudState?.fixedAssignments || {};
  Object.entries(localState?.fixedAssignments || {}).forEach(([key, fixed]) => {
    const cloudValue = cloudFixed[key];
    if (!cloudValue || cloudValue.originDate !== fixed.originDate) mismatches.push("cards fixos");
  });

  const cloudRestrictions = new Map((cloudState?.restrictions || []).map((restriction) => [String(restriction.id), restriction]));
  (localState?.restrictions || []).forEach((restriction) => {
    const cloudRestriction = cloudRestrictions.get(String(restriction.id));
    if (!cloudRestriction || cloudRestriction.start !== restriction.start || cloudRestriction.end !== restriction.end) {
      mismatches.push("restrições");
    }
  });

  const cloudHolidays = new Map((cloudState?.holidays || []).map((holiday) => [String(holiday.id), holiday]));
  (localState?.holidays || []).forEach((holiday) => {
    if (cloudHolidays.get(String(holiday.id))?.date !== holiday.date) mismatches.push("feriados");
  });
  return [...new Set(mismatches)];
}

function assertCloudCivilDates(cloudState) {
  const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
  const invalidAssignment = Object.keys(cloudState?.assignments || {}).some((key) => !isDate(key));
  const invalidFixed = Object.entries(cloudState?.fixedAssignments || {}).some(([key, fixed]) => {
    const [date] = key.split("|");
    return !isDate(date) || !isDate(fixed?.originDate || date);
  });
  const invalidRestriction = (cloudState?.restrictions || []).some(
    (restriction) => !isDate(restriction.start) || !isDate(restriction.end),
  );
  const invalidHoliday = (cloudState?.holidays || []).some((holiday) => !isDate(holiday.date));
  if (invalidAssignment || invalidFixed || invalidRestriction || invalidHoliday) {
    throw new Error("A nuvem devolveu datas com horário ou fuso. Atualize e reimplante o Apps Script; os dados locais não foram alterados.");
  }
}

async function pullFromCloud() {
  let previousState = null;
  let previousSyncMeta = null;
  try {
    setSyncBusy(true);
    updateSyncStatus("Nuvem: baixando...", "busy");
    const data = await requestCloudState();
    if (!data.exists || !data.state) {
      updateSyncStatus("Nuvem: ainda vazia", "dirty");
      alert("Ainda não existe escala salva na nuvem. Use Enviar para nuvem primeiro.");
      return;
    }
    assertCloudCivilDates(data.state);
    if (!D1_ENDPOINT && syncMeta.dirty && !confirm("Existem alterações locais ainda não enviadas. Baixar da nuvem vai substituir este navegador. Continuar?")) {
      updateSyncStatus();
      return;
    }
    const previousRawState = JSON.stringify(state);
    const restoredState = normalizeLoadedState(data.state);
    assertValidLoadedState(restoredState);
    previousState = state;
    previousSyncMeta = { ...syncMeta };
    if (previousRawState !== JSON.stringify(restoredState)) {
      pushUndoSnapshot(previousRawState);
      persistUndoStack();
      if (undoStack.at(-1) !== previousRawState) {
        throw new Error("O navegador ficou sem espaço para guardar a escala anterior em Desfazer.");
      }
    }
    state = restoredState;
    syncMeta = {
      version: Number(data.version || 0),
      updatedAt: data.updatedAt || null,
      lastSyncedAt: new Date().toISOString(),
      dirty: false,
    };
    renderAll();
    if (!saveState({ skipUndo: true, skipSyncDirty: true, preserveUndo: true })) {
      throw new Error("Não foi possível gravar a escala baixada.");
    }
    persistSyncMeta();
    alert("Escala baixada da nuvem com sucesso.");
  } catch (error) {
    if (previousState) state = previousState;
    if (previousSyncMeta) syncMeta = previousSyncMeta;
    try {
      renderAll();
    } catch (renderError) {
      updateSyncStatus();
    }
    updateSyncStatus("Nuvem: erro ao baixar", "error");
    alert(`Não consegui baixar da nuvem. Seus dados locais foram preservados. ${error.message || error}`);
  } finally {
    setSyncBusy(false);
  }
}

function closeSyncPasswordDialog() {
  if (!els.syncPasswordModal) return;
  els.syncPasswordModal.hidden = true;
  els.syncPasswordForm?.reset();
  if (els.syncPasswordError) els.syncPasswordError.textContent = "";
  pendingSyncForce = false;
}

function openSyncPasswordDialog(force = false) {
  if (!els.syncPasswordModal) return;
  pendingSyncForce = force;
  if (D1_ENDPOINT) {
    document.getElementById("sync-password-description").textContent = "Informe a senha de envio da escala.";
  }
  els.syncPasswordForm?.reset();
  if (els.syncPasswordError) els.syncPasswordError.textContent = "";
  els.syncPasswordModal.hidden = false;
  requestAnimationFrame(() => els.syncPassword?.focus());
}

function scheduleState(source = state) {
  const { restrictions, holidays, ...schedule } = source;
  return structuredClone(schedule);
}

function applyCloudRestrictions(data) {
  if (data.restrictionStorage !== "independent-v1") throw new Error("Atualize a implantação do Apps Script para ativar as restrições independentes.");
  if (!data.exists || !data.state || !Array.isArray(data.state.restrictions) || !Array.isArray(data.state.holidays)) throw new Error("A nuvem ainda não possui os dados das restrições.");
  assertCloudCivilDates(data.state);
  syncMeta.observedVersion = Number(data.version || 0);
  const changed = JSON.stringify(state.restrictions) !== JSON.stringify(data.state.restrictions) || JSON.stringify(state.holidays) !== JSON.stringify(data.state.holidays);
  state.restrictions = structuredClone(data.state.restrictions);
  state.holidays = structuredClone(data.state.holidays);
  if (changed) {
    saveState({ skipUndo: true, skipSyncDirty: true });
    renderAll();
  }
  updateSyncStatus();
  const conflicts = getMonthKeys().reduce((sum, key) => sum + SHIFT_TYPES.reduce((count, shift) => count + getAssignments(key)[shift].filter((id) => isRestricted(id, key) || (shift === "24x72" && isDayBeforeVacation(id, key))).length, 0), 0);
  const label = document.getElementById("restriction-sync-status");
  if (label) label.textContent = `Restrições conferidas em ${syncDateLabel(new Date().toISOString())}.${conflicts ? ` ${conflicts} card(s) com impedimento no mês; confira os avisos na escala.` : ""}`;
  return changed && conflicts > 0;
}

let restrictionRefresh = null;
function refreshCloudRestrictions() {
  if (!restrictionRefresh) restrictionRefresh = requestCloudState("restrictions").then((data) => { applyCloudRestrictions(data); return data; }).finally(() => { restrictionRefresh = null; });
  return restrictionRefresh;
}

let scheduleActionBusy = false;
async function withCurrentRestrictions(action) {
  if (scheduleActionBusy) return;
  scheduleActionBusy = true;
  const buttons = [els.autoFill, els.validateSchedule, els.completeSchedule, els.exportCsv, els.copyExcel].filter(Boolean);
  const previousDisabled = buttons.map((button) => button.disabled);
  buttons.forEach((button) => { button.disabled = true; });
  const label = document.getElementById("restriction-sync-status");
  if (label) label.textContent = "Consultando restrições antes de continuar...";
  try {
    try { await refreshCloudRestrictions(); }
    catch (error) {
      if (label) label.textContent = `Usando as restrições salvas neste aparelho. Não foi possível atualizar a nuvem: ${error.name === "AbortError" ? "tempo de resposta excedido" : error.message}. Confira novos impedimentos antes de enviar a escala.`;
      if (!confirm("Não foi possível consultar as restrições atuais na nuvem. Os dados deste aparelho podem estar desatualizados. Deseja continuar mesmo assim usando a cópia local?")) return;
    }
    await action();
  } catch (error) {
    alert(`Não foi possível concluir esta ação na escala. ${error.message}`);
  } finally {
    scheduleActionBusy = false;
    buttons.forEach((button, index) => { button.disabled = previousDisabled[index]; });
  }
}

async function pushToCloud(force = false, authorized = false) {
  if (!authorized) {
    openSyncPasswordDialog(force);
    return;
  }

  try {
    setSyncBusy(true);
    updateSyncStatus("Nuvem: enviando...", "busy");
    await refreshCloudRestrictions();
    const sentState = scheduleState();
    const response = await fetch(SYNC_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8", ...d1RequestHeaders() },
      body: JSON.stringify({
        action: "save",
        state: sentState,
        ...(D1_ENDPOINT ? {} : { password: SYNC_PASSWORD }),
        version: syncMeta.version || 0,
        force,
        source: location.href,
      }),
    });
    const data = await readCloudJson(response);
    if (D1_ENDPOINT && response.status === 401) sessionStorage.removeItem(D1_SESSION_KEY);
    if (data.conflict) {
      setSyncBusy(false);
      updateSyncStatus(`Nuvem: conflito v${data.currentVersion}`, "error");
      if (confirm("Existe uma versão mais nova na nuvem. Deseja substituir somente a escala e a equipe com seus dados locais? Férias, impedimentos e feriados permanecerão intactos.")) {
        await pushToCloud(true, true);
      }
      return;
    }
    if (!response.ok || !data.ok) throw new Error(data.error || `Erro HTTP ${response.status}`);
    const expectedState = { ...sentState, restrictions: [], holidays: [] };
    const verification = await requestCloudState();
    const dateMismatches = stateDateMismatches(expectedState, verification.state);
    if (dateMismatches.length) {
      syncMeta = {
        ...syncMeta,
        dirty: true,
      };
      persistSyncMeta();
      throw new Error(
        `A conferência da escala enviada encontrou diferenças em ${dateMismatches.join(", ")}. Sua cópia local foi preservada.`,
      );
    }
    const changedDuringUpload = JSON.stringify(scheduleState()) !== JSON.stringify(sentState);
    applyCloudRestrictions(verification);
    syncMeta = {
      version: Number(data.version || 0),
      updatedAt: verification.updatedAt || data.updatedAt || null,
      lastSyncedAt: new Date().toISOString(),
      dirty: changedDuringUpload,
    };
    saveState({ skipSyncDirty: true });
    renderAll();
    persistSyncMeta();
    updateSyncStatus(changedDuringUpload ? "Nuvem: envio concluído, mas há novas alterações locais ainda não enviadas." : "Nuvem: enviado com sucesso", changedDuringUpload ? "dirty" : "ok");
    setTimeout(() => updateSyncStatus(), 1800);
  } catch (error) {
    updateSyncStatus("Nuvem: erro ao enviar", "error");
    alert(`Não consegui enviar para a nuvem. ${error.message || error}`);
  } finally {
    setSyncBusy(false);
  }
}

function restoreLegacyCsvData() {
  if (!window.LEGACY_CSV_DATA) {
    alert("Não encontrei o arquivo legacy-data.js para restaurar os dados antigos.");
    return;
  }
  if (!confirm("Restaurar os dados antigos vai substituir novamente as escalas importadas da planilha. Continuar?")) return;
  applyLegacyCsvData({ force: true });
  renderAll();
  alert("Dados antigos restaurados com sucesso.");
}

function workedHoursForPersonOnDay(personId, key) {
  const day = getAssignments(key);
  if (day["24x72"].includes(personId)) return SHIFT_HOURS["24x72"];
  if (day["12x36"].includes(personId)) return SHIFT_HOURS["12x36"];
  if (day.Comercial.includes(personId)) return SHIFT_HOURS.Comercial;
  return 0;
}

function restHoursForPersonOnDay(personId, key) {
  if (isRestricted(personId, key)) return 0;
  return Math.max(0, 24 - workedHoursForPersonOnDay(personId, key));
}

function getTimelineStartKey() {
  const assignmentKeys = Object.keys(state.assignments || {});
  const restrictionKeys = (state.restrictions || []).map((restriction) => restriction.start);
  return [...assignmentKeys, ...restrictionKeys].filter(Boolean).sort((a, b) => a.localeCompare(b))[0] || getMonthKeys()[0];
}

function keysBetween(startKey, endKey) {
  const total = dayDistance(startKey, endKey);
  return Array.from({ length: total + 1 }, (_, index) => addDaysKey(startKey, index));
}

function formatRestDays(hours) {
  const days = hours / 24;
  const formatted = Number.isInteger(days) ? String(days) : days.toFixed(1).replace(".", ",");
  return `${formatted}d`;
}

function calculateStats() {
  return state.people.map((person) => {
    const stats = {
      person,
      month: {
        shifts24: 0,
        shifts12: 0,
        shiftsBusiness: 0,
        hours24: 0,
        hours12: 0,
        hoursBusiness: 0,
        workedHours: 0,
        restHours: 0,
        restDays: 0,
        restBalance: 0,
        restAlerts: 0,
        missingRestDays: 0,
        extraRestDays: 0,
        restrictions: 0,
      },
      accumulated: {
        shifts24: 0,
        shifts12: 0,
        shiftsBusiness: 0,
        hours24: 0,
        hours12: 0,
        hoursBusiness: 0,
        workedHours: 0,
        restHours: 0,
        restDays: 0,
        restBalance: 0,
        restAlerts: 0,
        missingRestDays: 0,
        extraRestDays: 0,
        restrictions: 0,
      },
    };

    const monthKeys = getMonthKeys();
    const lastDayOfMonth = monthKeys[monthKeys.length - 1];
    const accumulatedKeys = lastDayOfMonth >= REPORT_START_KEY ? keysBetween(REPORT_START_KEY, lastDayOfMonth) : [];

    Object.keys(state.assignments)
      .filter((k) => k >= REPORT_START_KEY && k <= lastDayOfMonth)
      .sort((a, b) => a.localeCompare(b))
      .forEach((k) => {
        const day = getAssignments(k);
        const inCurrentMonth = monthKeys.includes(k);

        if (day["24x72"].includes(person.id)) {
          stats.accumulated.shifts24 += 1;
          stats.accumulated.hours24 += SHIFT_HOURS["24x72"];
          stats.accumulated.workedHours += SHIFT_HOURS["24x72"];
          if (inCurrentMonth) {
            stats.month.shifts24 += 1;
            stats.month.hours24 += SHIFT_HOURS["24x72"];
            stats.month.workedHours += SHIFT_HOURS["24x72"];
          }
        }
        if (day["12x36"].includes(person.id)) {
          stats.accumulated.shifts12 += 1;
          stats.accumulated.hours12 += SHIFT_HOURS["12x36"];
          stats.accumulated.workedHours += SHIFT_HOURS["12x36"];
          if (inCurrentMonth) {
            stats.month.shifts12 += 1;
            stats.month.hours12 += SHIFT_HOURS["12x36"];
            stats.month.workedHours += SHIFT_HOURS["12x36"];
          }
        }
        if (day.Comercial.includes(person.id)) {
          stats.accumulated.shiftsBusiness += 1;
          stats.accumulated.hoursBusiness += SHIFT_HOURS.Comercial;
          stats.accumulated.workedHours += SHIFT_HOURS.Comercial;
          if (inCurrentMonth) {
            stats.month.shiftsBusiness += 1;
            stats.month.hoursBusiness += SHIFT_HOURS.Comercial;
            stats.month.workedHours += SHIFT_HOURS.Comercial;
          }
        }

        if (SHIFT_TYPES.some((shift) => day[shift].includes(person.id))) {
          const balance = restBalanceForAssignment(person.id, k);
          stats.accumulated.restBalance = balance;
          if (balance !== 0) {
            stats.accumulated.restAlerts += 1;
          }
          if (balance > 0) {
            stats.accumulated.missingRestDays += balance;
          }
          if (balance < 0) stats.accumulated.extraRestDays += Math.abs(balance);
          if (inCurrentMonth) {
            stats.month.restBalance = balance;
            if (balance !== 0) {
              stats.month.restAlerts += 1;
            }
            if (balance > 0) {
              stats.month.missingRestDays += balance;
            }
            if (balance < 0) stats.month.extraRestDays += Math.abs(balance);
          }
        }
      });

    monthKeys.forEach((key) => {
      if (key < REPORT_START_KEY) return;
      if (isRestricted(person.id, key)) stats.month.restrictions += 1;
      stats.month.restHours += restHoursForPersonOnDay(person.id, key);
    });

    accumulatedKeys.forEach((key) => {
      stats.accumulated.restHours += restHoursForPersonOnDay(person.id, key);
    });

    state.restrictions.forEach((restriction) => {
      if (restriction.personId !== person.id) return;
      const start = restriction.start <= lastDayOfMonth
        ? (restriction.start < REPORT_START_KEY ? REPORT_START_KEY : restriction.start)
        : null;
      if (!start) return;
      const end = restriction.end < lastDayOfMonth ? restriction.end : lastDayOfMonth;
      if (end < start) return;
      stats.accumulated.restrictions += dayDistance(start, addDaysKey(end, 1));
    });

    stats.month.restDays = stats.month.restHours / 24;
    stats.accumulated.restDays = stats.accumulated.restHours / 24;
    stats.month.ratio24VsOther = ratio24VsOther(stats.month);
    stats.accumulated.ratio24VsOther = ratio24VsOther(stats.accumulated);
    return stats;
  });
}

function ratio24VsOther(group) {
  const otherHours = group.hours12 + group.hoursBusiness;
  if (!group.hours24 && !otherHours) return 0;
  if (!otherHours) return Infinity;
  return group.hours24 / otherHours;
}

function formatRatio(value) {
  if (!Number.isFinite(value)) return "Sem base";
  return value.toFixed(2).replace(".", ",");
}

function renderStatsRanking(statsList) {
  els.statsRanking.innerHTML = `
    <article class="ranking-card">
      <div class="ranking-head">
        <div>
          <h3>Comparativo da equipe</h3>
          <p><strong>Dados contabilizados a partir de abril de 2026.</strong></p>
          <p>“Folgas a menos” soma os índices positivos; “Folgas a mais” soma, em dias, os índices negativos. As duas compensações são apresentadas separadamente.</p>
        </div>
      </div>
    </article>
  `;
}

function statsComparisonTable(statsList, group, title) {
  const rows = statsList
    .slice()
    .sort((a, b) => a.person.name.localeCompare(b.person.name, "pt-BR"))
    .map((stats) => {
      const values = stats[group];
      return `
        <tr>
          <th scope="row">${stats.person.name}<small>${getPersonShift(stats.person)}</small></th>
          <td>${values.shifts24}</td>
          <td>${values.shifts12}</td>
          <td>${values.shiftsBusiness}</td>
          <td><strong>${values.workedHours}h</strong></td>
          <td class="owes-rest">${values.missingRestDays}d</td>
          <td class="extra-rest">${values.extraRestDays}d</td>
          <td>${values.restrictions}</td>
        </tr>`;
    }).join("");
  return `
    <article class="stats-comparison-card">
      <h3>${title}</h3>
      <div class="stats-table-wrap">
        <table class="stats-comparison-table">
          <thead><tr><th>Pessoa</th><th>24x72</th><th>12x36</th><th>Comercial</th><th>Horas</th><th title="Soma dos dias de folga que faltaram">Folgas a menos</th><th title="Soma dos dias de folga concedidos além do previsto">Folgas a mais</th><th>Restrição</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </article>`;
}

function renderStats() {
  const statsList = calculateStats();
  renderStatsRanking(statsList);
  const monthName = currentDate.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  els.statsGrid.innerHTML = [
    statsComparisonTable(statsList, "month", `Mês selecionado — ${monthName}`),
    statsComparisonTable(statsList, "accumulated", `Acumulado até ${monthName}`),
  ].join("");
}

function sorted12x36People(key) {
  return peopleIn12x36Month(key).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

function rotationMonthRow(key) {
  const selectedPeople = sorted12x36People(key);
  const selectedIds = new Set(selectedPeople.map((person) => person.id));
  const repeatedPeople = selectedPeople.filter((person) => adjacent12x36Months(person.id, key).length);
  const chips = selectedPeople.length
    ? selectedPeople.map((person) => {
      const conflicts = adjacent12x36Months(person.id, key);
      const warning = conflicts.length
        ? `Repete o 12x36 em ${conflicts.map(formattedMonth).join(" e ")}.`
        : "Retirar do 12x36 neste mês";
      return `
        <span class="rotation-person ${conflicts.length ? "has-conflict" : ""}" title="${escapeHtmlValue(warning)}">
          ${escapeHtmlValue(person.name)}
          ${conflicts.length ? '<b aria-label="Repetição consecutiva">!</b>' : ""}
          <button type="button" data-remove-rotation-person="${person.id}" data-rotation-month="${key}" aria-label="Retirar ${escapeHtmlValue(person.name)} do 12x36" title="Retirar do 12x36">×</button>
        </span>`;
    }).join("")
    : '<span class="rotation-empty">Sem plantonista definido</span>';

  const candidateOptions = state.people
    .filter((person) => !selectedIds.has(person.id))
    .filter((person) => getPersonShift(person, key) !== "Comercial Fixo")
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
    .map((person) => {
      const conflicts = adjacent12x36Months(person.id, key);
      const suffix = conflicts.length ? ` (já está em ${conflicts.map(formattedMonth).join(" e ")})` : "";
      return `<option value="${person.id}" ${conflicts.length ? "disabled" : ""}>${escapeHtmlValue(person.name)}${escapeHtmlValue(suffix)}</option>`;
    }).join("");

  return `
    <article class="rotation-row ${selectedPeople.length ? "" : "is-empty"} ${repeatedPeople.length ? "has-conflict" : ""}">
      <div class="rotation-month">
        <strong>${formattedMonth(key)}</strong>
        ${repeatedPeople.length ? '<span title="Há pessoa repetida em mês consecutivo">Revisar rodízio</span>' : ""}
      </div>
      <div class="rotation-people">${chips}</div>
      <label class="rotation-add">
        <span>Adicionar</span>
        <select data-add-rotation-month="${key}">
          <option value="">Selecionar pessoa</option>
          ${candidateOptions}
        </select>
      </label>
    </article>`;
}

function render12x36RotationPlanner() {
  if (!els.rotationList || !els.rotationStartMonth) return;
  els.rotationStartMonth.value = rotationStartMonth;
  const keys = Array.from({ length: 12 }, (_, index) => addMonthsKey(rotationStartMonth, index));
  els.rotationList.innerHTML = keys.map(rotationMonthRow).join("");
}

function render12x36RotationDialog() {
  els.rotationDialogContent.innerHTML = rotationMonthRow(monthKey());
}

function renderPeople() {
  els.peopleList.innerHTML = "";
  els.restrictionPeople.innerHTML = "";

  state.people.forEach((person) => {
    const selectedShift = getPersonShift(person);
    const checkboxLabel = document.createElement("label");
    checkboxLabel.className = "restriction-person-option";
    checkboxLabel.innerHTML = `<input type="checkbox" name="restriction-person" value="${person.id}" /> <span>${person.name}</span>`;
    els.restrictionPeople.appendChild(checkboxLabel);

    const row = document.createElement("article");
    row.className = "person-row";
    row.innerHTML = `
      <div>
        <h3>${person.name}</h3>
        <p>Regime deste mês</p>
      </div>
      <select class="row-shift-select" data-shift-person="${person.id}">
        ${PERSON_SHIFT_TYPES.map((shift) => `<option value="${shift}" ${shift === selectedShift ? "selected" : ""}>${shift}</option>`).join("")}
      </select>
      <button class="danger-action" data-remove-person="${person.id}">Remover</button>
    `;
    els.peopleList.appendChild(row);
  });

  if (!state.people.length) {
    els.peopleList.innerHTML = '<div class="empty-state">Cadastre a primeira pessoa da equipe.</div>';
    els.restrictionPeople.innerHTML = '<span class="empty-state">Cadastre pessoas na aba Equipe.</span>';
  }
  render12x36RotationPlanner();
}

function overlappingRestrictions(personIds, start, end, ignoredRestrictionId = null) {
  const selectedIds = new Set(personIds);
  return state.restrictions.filter((restriction) => {
    if (restriction.id === ignoredRestrictionId || !selectedIds.has(restriction.personId)) return false;
    return restriction.start <= end && restriction.end >= start;
  });
}

function alertRestrictionOverlaps(conflicts) {
  const lines = conflicts
    .map((restriction) => {
      const person = findPerson(restriction.personId);
      return `• ${person?.name || "Pessoa removida"}: ${restriction.type}, ${formatDate(restriction.start)} até ${formatDate(restriction.end)}`;
    })
    .join("\n");
  alert(`Não foi possível salvar. Já existe restrição no mesmo período para:\n\n${lines}\n\nAltere o período ou desmarque essas pessoas.`);
}

function vacationPeriodDays(restriction) {
  return dayDistance(restriction.start, addDaysKey(restriction.end, 1));
}

function vacationPeriodNumber(restriction) {
  const period = Number(restriction?.vacationPeriod);
  return [1, 2, 3].includes(period) ? period : null;
}

function vacationCompetenceYear(restriction) {
  const year = Number(restriction?.vacationYear);
  return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : null;
}

function vacationPeriodName(restriction) {
  const period = vacationPeriodNumber(restriction);
  return period ? `${period}º período` : "Período não informado";
}

function vacationMetadataText(restriction) {
  if (!isVacationRestriction(restriction)) return "";
  const year = vacationCompetenceYear(restriction);
  return `${vacationPeriodName(restriction)} · competência ${year || "não informada"}`;
}

function vacationRuleIssues(restriction, ignoredRestrictionId = null) {
  if (!isVacationRestriction(restriction) || !restriction.start || !restriction.end) return [];
  const issues = [];
  const period = vacationPeriodNumber(restriction);
  const competenceYear = vacationCompetenceYear(restriction);

  if (!period || !competenceYear) {
    const missing = [!period ? "o período" : "", !competenceYear ? "o ano de competência" : ""].filter(Boolean).join(" e ");
    issues.push({
      category: "missing-metadata",
      message: `Informe ${missing} destas férias.`,
    });
    return issues;
  }

  const periods = state.restrictions
    .filter((item) => item.id !== ignoredRestrictionId)
    .filter((item) => item.personId === restriction.personId && isVacationRestriction(item))
    .filter((item) => vacationCompetenceYear(item) === competenceYear)
    .concat(restriction)
    .sort((a, b) => (vacationPeriodNumber(a) || 99) - (vacationPeriodNumber(b) || 99) || a.start.localeCompare(b.start));
  const duplicatePeriodCount = periods.filter((item) => vacationPeriodNumber(item) === period).length;

  if (period === 1) {
    const startDate = new Date(`${restriction.start}T12:00:00`);
    const weekday = startDate.getDay();
    const weekdayName = startDate.toLocaleDateString("pt-BR", { weekday: "long" });
    if (weekday === 0 || weekday === 6) {
      issues.push({
        category: "weekend",
        message: `O primeiro período de férias começa em ${weekdayName}. Ele não deve começar no sábado ou domingo.`,
      });
    } else if (weekday === 5) {
      issues.push({
        category: "weekly-rest",
        message: "O primeiro período de férias começa na sexta-feira. Ele deve começar entre segunda e quinta-feira.",
      });
    }
  }

  if (duplicatePeriodCount > 1) {
    issues.push({
      category: "duplicate-period",
      message: `O ${period}º período da competência ${competenceYear} foi cadastrado mais de uma vez.`,
    });
  }

  if (periods.length > 3) {
    issues.push({
      category: "too-many-periods",
      message: `Há ${periods.length} períodos de férias na competência ${competenceYear}. O limite definido é de 3 períodos.`,
    });
  }

  if (period === 1) {
    const totalDays = periods.reduce((total, item) => total + vacationPeriodDays(item), 0);
    if (totalDays !== 30) {
      issues.push({
        category: "total-days",
        message: `Os ${periods.length} período(s) da competência ${competenceYear} totalizam ${totalDays} dia(s), em vez de 30.`,
      });
    }
  }

  return issues;
}

function vacationIssuesHtml(issues) {
  if (!issues.length) return "";
  return `<div class="vacation-rule-warnings">${issues
    .map((issue) => `<span class="vacation-rule-warning issue-${issue.category}" title="${escapeHtmlValue(issue.message)}">! ${escapeHtmlValue(issue.message)}</span>`)
    .join("")}</div>`;
}

function confirmVacationRuleIssues(restrictions, ignoredRestrictionId = null) {
  const lines = restrictions.flatMap((restriction) => {
    const person = findPerson(restriction.personId);
    return vacationRuleIssues(restriction, ignoredRestrictionId)
      .map((issue) => `• ${person?.name || "Pessoa"}: ${issue.message}`);
  });
  const uniqueLines = [...new Set(lines)];
  if (!uniqueLines.length) return true;
  return confirm(`Atenção aos critérios de férias configurados na Escala EVR:\n\n${uniqueLines.join("\n")}\n\nDeseja salvar mesmo assim?`);
}

function restrictionTypeOptions(selectedType) {
  const types = [...new Set([...RESTRICTION_TYPES, selectedType].filter(Boolean))];
  return types.map((type) => `<option value="${type}" ${type === selectedType ? "selected" : ""}>${type}</option>`).join("");
}

function vacationPeriodOptions(selectedPeriod) {
  const selected = vacationPeriodNumber({ vacationPeriod: selectedPeriod });
  return `
    <option value="" ${selected ? "" : "selected"}>Selecione</option>
    ${[1, 2, 3].map((period) => `<option value="${period}" ${period === selected ? "selected" : ""}>${period}º período</option>`).join("")}
  `;
}

function updateCreateVacationFields() {
  if (!els.restrictionType) return;
  const isVacation = normalizeLegacyText(els.restrictionType.value) === "FERIAS";
  els.restrictionForm.querySelectorAll(".vacation-metadata-field").forEach((field) => {
    field.hidden = !isVacation;
  });
  [els.restrictionVacationPeriod, els.restrictionVacationYear].forEach((control) => {
    if (!control) return;
    control.disabled = !isVacation;
    control.required = isVacation;
  });
  if (isVacation && !els.restrictionVacationYear.value) {
    els.restrictionVacationYear.value = String(currentDate.getFullYear());
  }
}

function updateEditVacationFields(item, type) {
  const isVacation = normalizeLegacyText(type) === "FERIAS";
  item.querySelectorAll(".vacation-edit-field").forEach((field) => {
    field.classList.toggle("is-hidden", !isVacation);
    field.querySelectorAll("input, select").forEach((control) => {
      control.disabled = !isVacation;
    });
  });
  const yearInput = item.querySelector('[data-edit-field="vacationYear"]');
  if (isVacation && yearInput && !yearInput.value) yearInput.value = String(currentDate.getFullYear());
}

function restrictionPersonOptions(selectedPersonId) {
  return state.people
    .map((person) => `<option value="${person.id}" ${person.id === selectedPersonId ? "selected" : ""}>${person.name}</option>`)
    .join("");
}

function escapeHtmlValue(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function monthLabel(key) {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}

function restrictionMonthKeys() {
  const months = new Set();
  state.restrictions.forEach((restriction) => {
    let key = restriction.start.slice(0, 7);
    const end = restriction.end.slice(0, 7);
    while (key <= end) {
      months.add(key);
      key = monthKey(new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 1));
    }
  });
  return [...months].sort((a, b) => a.localeCompare(b));
}

function renderRestrictionFilter() {
  if (!els.restrictionFilter) return;
  const currentValue = restrictionFilterValue;
  const currentMonth = monthKey();
  const monthOptions = restrictionMonthKeys()
    .map((key) => `<option value="${key}" ${currentValue === key ? "selected" : ""}>${monthLabel(key)}</option>`)
    .join("");

  els.restrictionFilter.innerHTML = `
    <option value="active" ${currentValue === "active" ? "selected" : ""}>Ativas e futuras</option>
    <option value="all" ${currentValue === "all" ? "selected" : ""}>Tudo</option>
    <option value="current" ${currentValue === "current" ? "selected" : ""}>Mês selecionado (${monthLabel(currentMonth)})</option>
    ${monthOptions}
  `;

  if (!els.restrictionPersonFilter) return;
  if (restrictionPersonFilterValue !== "all" && !findPerson(restrictionPersonFilterValue)) {
    restrictionPersonFilterValue = "all";
  }
  const personOptions = state.people
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
    .map((person) => `<option value="${person.id}" ${restrictionPersonFilterValue === person.id ? "selected" : ""}>${escapeHtmlValue(person.name)}</option>`)
    .join("");
  els.restrictionPersonFilter.innerHTML = `
    <option value="all" ${restrictionPersonFilterValue === "all" ? "selected" : ""}>Todos os servidores</option>
    ${personOptions}
  `;
}

function restrictionMatchesFilter(restriction) {
  if (restrictionPersonFilterValue !== "all" && restriction.personId !== restrictionPersonFilterValue) return false;
  if (restrictionFilterValue === "active") return restriction.end >= dateKey(new Date());
  if (restrictionFilterValue === "all") return true;
  const filterMonth = restrictionFilterValue === "current" ? monthKey() : restrictionFilterValue;
  const start = `${filterMonth}-01`;
  const end = addDaysKey(monthKey(new Date(Number(filterMonth.slice(0, 4)), Number(filterMonth.slice(5, 7)), 1)), -1);
  return restriction.start <= end && restriction.end >= start;
}

function hasVacationInYear(personId, year) {
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  return state.restrictions.some((restriction) => {
    if (restriction.personId !== personId || normalizeLegacyText(restriction.type) !== "FERIAS") return false;
    const competenceYear = vacationCompetenceYear(restriction);
    return competenceYear ? competenceYear === Number(year) : restriction.start <= end && restriction.end >= start;
  });
}

function renderVacationCheck() {
  if (!els.vacationCheck) return;
  const year = currentDate.getFullYear();
  const people = state.people.slice().sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  if (!people.length) {
    els.vacationCheck.innerHTML = "";
    return;
  }

  if (restrictionPersonFilterValue !== "all") {
    const person = findPerson(restrictionPersonFilterValue);
    const vacations = state.restrictions
      .filter((restriction) => restriction.personId === restrictionPersonFilterValue && isVacationRestriction(restriction))
      .sort((a, b) => a.start.localeCompare(b.start));
    const vacationsByYear = vacations.reduce((groups, restriction) => {
      const competenceYear = vacationCompetenceYear(restriction);
      const groupKey = competenceYear ? String(competenceYear) : "unknown";
      if (!groups[groupKey]) groups[groupKey] = [];
      groups[groupKey].push(restriction);
      return groups;
    }, {});
    const composition = Object.entries(vacationsByYear)
      .sort(([yearA], [yearB]) => yearA === "unknown" ? 1 : yearB === "unknown" ? -1 : yearB.localeCompare(yearA))
      .map(([competenceYear, periods]) => {
        periods.sort((a, b) => (vacationPeriodNumber(a) || 99) - (vacationPeriodNumber(b) || 99) || a.start.localeCompare(b.start));
        const totalDays = periods.reduce((total, restriction) => total + vacationPeriodDays(restriction), 0);
        return `
          <div class="vacation-composition-year">
            <strong>Competência ${competenceYear === "unknown" ? "não informada" : competenceYear}: ${totalDays} dia(s) em ${periods.length} período(s)</strong>
            <div class="vacation-period-list">
              ${periods.map((restriction) => `
                <span title="${escapeHtmlValue(restriction.note || "Férias")}">
                  <em>${vacationPeriodName(restriction)}</em>
                  ${formatDate(restriction.start)} a ${formatDate(restriction.end)}
                  <b>${vacationPeriodDays(restriction)} dias</b>
                </span>`).join("")}
            </div>
          </div>`;
      }).join("");
    const incompleteMetadataCount = vacations.filter((restriction) => !vacationPeriodNumber(restriction) || !vacationCompetenceYear(restriction)).length;

    els.vacationCheck.className = `vacation-check person-vacation-check ${vacations.length && !incompleteMetadataCount ? "is-complete" : "has-missing"}`;
    els.vacationCheck.innerHTML = `
      <div class="vacation-person-head">
        <strong>Férias de ${escapeHtmlValue(person?.name || "Servidor")}</strong>
        <span>${vacations.length ? `${vacations.length} período(s) cadastrado(s)${incompleteMetadataCount ? ` · ${incompleteMetadataCount} aguardando período e competência` : ""}` : "Nenhum período de férias cadastrado"}</span>
      </div>
      ${composition ? `<div class="vacation-composition">${composition}</div>` : ""}
    `;
    return;
  }

  const missing = people.filter((person) => !hasVacationInYear(person.id, year));
  if (!missing.length) {
    els.vacationCheck.className = "vacation-check is-complete";
    els.vacationCheck.innerHTML = `
      <div>
        <strong>Férias ${year}</strong>
        <span>Toda a equipe tem férias cadastrada neste ano.</span>
      </div>
    `;
    return;
  }

  els.vacationCheck.className = "vacation-check has-missing";
  els.vacationCheck.innerHTML = `
    <div>
      <strong>Férias ${year}</strong>
      <span>${missing.length} pessoa(s) ainda sem férias cadastrada neste ano.</span>
    </div>
    <div class="vacation-missing-list">
      ${missing.map((person) => `<span>${person.name}</span>`).join("")}
    </div>
  `;
}

function renderRestrictionEditItem(restriction, person, vacationIssues = []) {
  const isVacation = isVacationRestriction(restriction);
  return `
    <div class="restriction-edit-grid">
      <label>
        Pessoa
        <select data-edit-field="personId">${restrictionPersonOptions(restriction.personId)}</select>
      </label>
      <label>
        Tipo
        <select data-edit-field="type">${restrictionTypeOptions(restriction.type)}</select>
      </label>
      <label class="vacation-edit-field ${isVacation ? "" : "is-hidden"}">
        Período das férias
        <select data-edit-field="vacationPeriod" ${isVacation ? "" : "disabled"}>${vacationPeriodOptions(restriction.vacationPeriod)}</select>
      </label>
      <label class="vacation-edit-field ${isVacation ? "" : "is-hidden"}">
        Ano de competência
        <input data-edit-field="vacationYear" type="number" inputmode="numeric" min="2000" max="2100" value="${vacationCompetenceYear(restriction) || ""}" ${isVacation ? "" : "disabled"} />
      </label>
      <label>
        Início
        <input data-edit-field="start" type="date" value="${restriction.start}" />
      </label>
      <label>
        Fim
        <input data-edit-field="end" type="date" value="${restriction.end}" />
      </label>
      <label class="wide">
        Observação
        <input data-edit-field="note" type="text" value="${escapeHtmlValue(restriction.note)}" />
      </label>
    </div>
    ${vacationIssuesHtml(vacationIssues)}
    <div class="restriction-actions">
      <button class="primary-action compact-action" type="button" data-save-restriction="${restriction.id}">Salvar</button>
      <button class="secondary-action compact-action" type="button" data-cancel-restriction-edit="${restriction.id}">Cancelar</button>
      <button class="danger-action" type="button" data-remove-restriction="${restriction.id}">Remover</button>
    </div>
  `;
}

function renderRestrictionViewItem(restriction, person, vacationIssues = []) {
  const vacationMetadata = vacationMetadataText(restriction);
  return `
    <div>
      <h3>${person?.name || "Pessoa removida"} - ${restriction.type}</h3>
      <p>${formatDate(restriction.start)} até ${formatDate(restriction.end)}${vacationMetadata ? ` · <strong class="restriction-vacation-meta">${vacationMetadata}</strong>` : ""}${restriction.note ? ` - ${restriction.note}` : ""}</p>
      ${vacationIssuesHtml(vacationIssues)}
    </div>
    <div class="restriction-actions">
      <button class="secondary-action compact-action" type="button" data-edit-restriction="${restriction.id}">Editar</button>
      <button class="danger-action" type="button" data-remove-restriction="${restriction.id}">Remover</button>
    </div>
  `;
}

function updateRestrictionFromEditItem(id) {
  const item = els.restrictionList.querySelector(`[data-restriction-id="${id}"]`);
  if (!item) return;
  const valueFor = (field) => item.querySelector(`[data-edit-field="${field}"]`)?.value || "";
  const start = valueFor("start");
  const end = valueFor("end");
  if (!start || !end || end < start) {
    alert("Verifique as datas da restrição.");
    return;
  }

  const restriction = state.restrictions.find((entry) => entry.id === id);
  if (!restriction) return;
  const personId = valueFor("personId");
  const proposedType = valueFor("type");
  const isVacation = normalizeLegacyText(proposedType) === "FERIAS";
  const vacationPeriod = isVacation ? Number(valueFor("vacationPeriod")) : null;
  const vacationYear = isVacation ? Number(valueFor("vacationYear")) : null;
  if (isVacation && (![1, 2, 3].includes(vacationPeriod) || !Number.isInteger(vacationYear) || vacationYear < 2000 || vacationYear > 2100)) {
    alert("Informe o período das férias e um ano de competência válido.");
    return;
  }
  const proposedRestriction = {
    ...restriction,
    personId,
    type: proposedType,
    start,
    end,
    note: valueFor("note").trim(),
    vacationPeriod,
    vacationYear,
  };
  const conflicts = overlappingRestrictions([personId], start, end, id);
  if (conflicts.length) {
    alertRestrictionOverlaps(conflicts);
    return;
  }
  if (!confirmVacationRuleIssues([proposedRestriction], id)) return;
  Object.assign(restriction, proposedRestriction);
  removeAssignmentsBlockedByRestriction(restriction);

  editingRestrictionId = null;
  saveState();
  renderAll();
}

function renderRestrictions() {
  renderRestrictionFilter();
  renderVacationCheck();
  els.restrictionList.innerHTML = "";
  const filteredRestrictions = state.restrictions
    .slice()
    .filter(restrictionMatchesFilter)
    .sort((a, b) => a.start.localeCompare(b.start));
  filteredRestrictions.forEach((restriction) => {
    const person = findPerson(restriction.personId);
    const vacationIssues = vacationRuleIssues(restriction, restriction.id);
    const item = document.createElement("article");
    const vacationIssueClass = vacationIssues.length ? `has-vacation-issues vacation-issue-${vacationIssues[0].category}` : "";
    item.className = `restriction-item ${editingRestrictionId === restriction.id ? "is-editing" : ""} ${vacationIssueClass}`.trim();
    item.dataset.restrictionId = restriction.id;
    item.innerHTML = editingRestrictionId === restriction.id
      ? renderRestrictionEditItem(restriction, person, vacationIssues)
      : renderRestrictionViewItem(restriction, person, vacationIssues);
    els.restrictionList.appendChild(item);
  });

  if (!filteredRestrictions.length) {
    const selectedPerson = restrictionPersonFilterValue === "all" ? null : findPerson(restrictionPersonFilterValue);
    els.restrictionList.innerHTML = state.restrictions.length
      ? `<div class="empty-state">Nenhuma restrição encontrada${selectedPerson ? ` para ${escapeHtmlValue(selectedPerson.name)}` : ""} neste filtro.</div>`
      : '<div class="empty-state">Nenhuma restrição cadastrada.</div>';
  }

  els.holidayList.innerHTML = "";
  state.holidays
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach((holiday) => {
      const item = document.createElement("article");
      item.className = "restriction-item holiday-item";
      item.innerHTML = `
        <div>
          <h3>${holiday.name}</h3>
          <p>${formatDate(holiday.date)}</p>
        </div>
        <button class="danger-action" data-remove-holiday="${holiday.id}">Remover</button>
      `;
      els.holidayList.appendChild(item);
    });

  if (!state.holidays.length) {
    els.holidayList.innerHTML = '<div class="empty-state">Nenhum feriado cadastrado.</div>';
  }
}

function renderAll() {
  renderCalendar();
  if (els.rotationDialog?.open) render12x36RotationDialog();
  renderAvailable();
  renderStats();
  renderPeople();
  renderRestrictions();
  updateCreateVacationFields();
  updateUndoButton();
  if (els.checkScale) els.checkScale.textContent = reviewMode ? "Ocultar conferência" : "Conferir escala";
  updateSyncStatus();
}

els.tabs.forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.tab === "restrictions") {
      window.open("ferias.html?admin=1", "_blank", "noopener");
      return;
    }
    els.tabs.forEach((tab) => tab.classList.remove("active"));
    els.pages.forEach((page) => page.classList.remove("active"));
    button.classList.add("active");
    document.getElementById(`${button.dataset.tab}-tab`).classList.add("active");
  });
});

els.prevMonth.addEventListener("click", () => {
  currentDate.setMonth(currentDate.getMonth() - 1);
  renderAll();
});

els.nextMonth.addEventListener("click", () => {
  currentDate.setMonth(currentDate.getMonth() + 1);
  renderAll();
});

els.monthPicker.addEventListener("change", (event) => {
  const [year, month] = event.target.value.split("-").map(Number);
  currentDate = new Date(year, month - 1, 1);
  renderAll();
});

els.autoFill.addEventListener("click", () => withCurrentRestrictions(autoFill24x72));
els.validateSchedule.addEventListener("click", () => withCurrentRestrictions(validateCurrentSchedule));
els.completeSchedule.addEventListener("click", () => withCurrentRestrictions(completeCurrentSchedule));
els.undoAction?.addEventListener("click", undoLastChange);
els.checkScale.addEventListener("click", () => {
  reviewMode = !reviewMode;
  els.checkScale.textContent = reviewMode ? "Ocultar conferência" : "Conferir escala";
  renderAll();
});
els.exportData.addEventListener("click", exportBackup);
els.exportCsv?.addEventListener("click", () => exportMonthCsv());
els.copyExcel?.addEventListener("click", () => exportMonthCsv(openExcelClipboard));
document.getElementById("excel-copy-confirm")?.addEventListener("click", async () => {
  const text = document.getElementById("excel-copy-text");
  const status = document.getElementById("excel-copy-status");
  try {
    await navigator.clipboard.writeText(text.value);
    status.textContent = "Copiado. Cole na coluna B do Excel.";
  } catch {
    text.focus();
    text.select();
    status.textContent = "Texto selecionado. Use Ctrl+C ou ⌘C para copiar.";
  }
});
els.importData.addEventListener("click", () => els.importFile.click());
els.importFile.addEventListener("change", (event) => importBackupFile(event.target.files[0]));
els.syncPull?.addEventListener("click", pullFromCloud);
els.syncPush?.addEventListener("click", () => pushToCloud(false));
els.syncPasswordCancel?.addEventListener("click", closeSyncPasswordDialog);
els.syncPasswordModal?.addEventListener("click", (event) => {
  if (event.target === els.syncPasswordModal) closeSyncPasswordDialog();
});
els.syncPasswordForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!D1_ENDPOINT && els.syncPassword.value !== SYNC_PASSWORD) {
    els.syncPasswordError.textContent = "Senha incorreta. Confira e tente novamente.";
    els.syncPassword.select();
    return;
  }
  const force = pendingSyncForce;
  if (D1_ENDPOINT) sessionStorage.setItem(D1_SESSION_KEY, els.syncPassword.value.trim());
  closeSyncPasswordDialog();
  pushToCloud(force, true);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !els.syncPasswordModal?.hidden) closeSyncPasswordDialog();
});
els.restoreLegacy?.addEventListener("click", restoreLegacyCsvData);
els.clearMonth.addEventListener("click", clearCurrentMonth);

attachDropZone(els.availableList, removeFromSourceDay);

els.personForm.addEventListener("submit", (event) => {
  event.preventDefault();
  state.people.push({
    id: crypto.randomUUID(),
    name: els.personName.value.trim(),
    baseShift: els.personShift.value,
  });
  els.personForm.reset();
  saveState();
  renderAll();
});

els.peopleList.addEventListener("click", (event) => {
  const id = event.target.dataset.removePerson;
  if (!id) return;
  if (!confirm("Remover esta pessoa e suas escalas/restrições?")) return;
  state.people = state.people.filter((person) => person.id !== id);
  Object.keys(state.assignments).forEach((key) => {
    removePersonFromDay(id, key);
  });
  Object.values(state.monthlyShifts).forEach((shifts) => delete shifts[id]);
  saveState();
  renderAll();
});

els.peopleList.addEventListener("change", (event) => {
  const id = event.target.dataset.shiftPerson;
  if (!id) return;
  const person = findPerson(id);
  const conflicts = event.target.value === "12x36" && person ? adjacent12x36Months(id, monthKey()) : [];
  if (conflicts.length) {
    alertConsecutive12x36(person, monthKey(), conflicts);
    renderPeople();
    return;
  }
  setPersonShift(id, event.target.value);
  saveState();
  renderAll();
});

els.rotationStartMonth?.addEventListener("change", (event) => {
  if (!/^\d{4}-\d{2}$/.test(event.target.value)) return;
  rotationStartMonth = event.target.value;
  render12x36RotationPlanner();
});

function addRotationPerson(event) {
  const key = event.target.dataset.addRotationMonth;
  const personId = event.target.value;
  if (!key || !personId) return;
  const person = findPerson(personId);
  if (!person || ["12x36", "Comercial Fixo"].includes(getPersonShift(person, key))) return;
  const conflicts = adjacent12x36Months(personId, key);
  if (conflicts.length) {
    alertConsecutive12x36(person, key, conflicts);
    event.target.value = "";
    return;
  }
  setPersonShift(personId, "12x36", key);
  saveState();
  renderAll();
  if (els.rotationDialog?.open) els.rotationDialogContent.querySelector("select").focus();
}

function removeRotationPerson(event) {
  const personId = event.target.dataset.removeRotationPerson;
  const key = event.target.dataset.rotationMonth;
  if (!personId || !key) return;
  removePersonFrom12x36Month(personId, key);
  saveState();
  renderAll();
  if (els.rotationDialog?.open) els.rotationDialogContent.querySelector("select").focus();
}

[els.rotationList, els.rotationDialogContent].forEach((container) => {
  container?.addEventListener("change", addRotationPerson);
  container?.addEventListener("click", removeRotationPerson);
});

els.rotationDialog?.addEventListener("close", () => {
  els.calendarGrid.querySelector(".rotation-header-button")?.focus();
});

els.restrictionForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const start = els.restrictionStart.value;
  const end = els.restrictionEnd.value;
  if (!start || !end || end < start) {
    alert("Verifique as datas da restrição.");
    return;
  }
  const personIds = [...els.restrictionPeople.querySelectorAll('input[name="restriction-person"]:checked')]
    .map((input) => input.value);
  if (!personIds.length) {
    alert("Marque pelo menos uma pessoa.");
    return;
  }
  const conflicts = overlappingRestrictions(personIds, start, end);
  if (conflicts.length) {
    alertRestrictionOverlaps(conflicts);
    return;
  }
  const restrictionType = els.restrictionType.value;
  const isVacation = normalizeLegacyText(restrictionType) === "FERIAS";
  const vacationPeriod = isVacation ? Number(els.restrictionVacationPeriod.value) : null;
  const vacationYear = isVacation ? Number(els.restrictionVacationYear.value) : null;
  if (isVacation && (![1, 2, 3].includes(vacationPeriod) || !Number.isInteger(vacationYear) || vacationYear < 2000 || vacationYear > 2100)) {
    alert("Informe o período das férias e um ano de competência válido.");
    return;
  }
  const restrictions = personIds.map((personId) => ({
    id: crypto.randomUUID(),
    personId,
    type: restrictionType,
    start,
    end,
    note: els.restrictionNote.value.trim(),
    vacationPeriod,
    vacationYear,
  }));
  if (!confirmVacationRuleIssues(restrictions)) return;
  restrictions.forEach((restriction) => {
    state.restrictions.push(restriction);
    removeAssignmentsBlockedByRestriction(restriction);
  });
  els.restrictionForm.reset();
  updateCreateVacationFields();
  saveState();
  renderAll();
});

els.restrictionType?.addEventListener("change", updateCreateVacationFields);

els.restrictionFilter?.addEventListener("change", (event) => {
  restrictionFilterValue = event.target.value;
  editingRestrictionId = null;
  renderRestrictions();
});

els.restrictionPersonFilter?.addEventListener("change", (event) => {
  restrictionPersonFilterValue = event.target.value;
  if (restrictionPersonFilterValue !== "all") restrictionFilterValue = "all";
  editingRestrictionId = null;
  renderRestrictions();
});

els.restrictionList.addEventListener("click", (event) => {
  const editId = event.target.dataset.editRestriction;
  if (editId) {
    editingRestrictionId = editId;
    renderRestrictions();
    return;
  }

  const cancelEditId = event.target.dataset.cancelRestrictionEdit;
  if (cancelEditId) {
    editingRestrictionId = null;
    renderRestrictions();
    return;
  }

  const saveId = event.target.dataset.saveRestriction;
  if (saveId) {
    updateRestrictionFromEditItem(saveId);
    return;
  }

  const id = event.target.dataset.removeRestriction;
  if (id) {
    if (!confirm("Remover esta restrição?")) return;
    state.restrictions = state.restrictions.filter((restriction) => restriction.id !== id);
    if (editingRestrictionId === id) editingRestrictionId = null;
    saveState();
    renderAll();
  }
});

els.restrictionList.addEventListener("change", (event) => {
  if (event.target.dataset.editField !== "type") return;
  const item = event.target.closest("[data-restriction-id]");
  if (item) updateEditVacationFields(item, event.target.value);
});

els.holidayForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const date = els.holidayDate.value;
  const name = els.holidayName.value.trim();
  if (!date || !name) return;
  state.holidays = state.holidays.filter((holiday) => holiday.date !== date);
  state.holidays.push({
    id: crypto.randomUUID(),
    date,
    name,
  });
  els.holidayForm.reset();
  saveState();
  renderAll();
});

els.holidayList.addEventListener("click", (event) => {
  const id = event.target.dataset.removeHoliday;
  if (!id) return;
  if (!confirm("Remover este feriado?")) return;
  state.holidays = state.holidays.filter((holiday) => holiday.id !== id);
  saveState();
  renderAll();
});

renderAll();
function updateRestrictionCache() {
  refreshCloudRestrictions().catch((error) => {
    const label = document.getElementById("restriction-sync-status");
    if (label) label.textContent = `Restrições não atualizadas: ${error.message}`;
  });
}
window.addEventListener("focus", updateRestrictionCache);
window.addEventListener("online", updateRestrictionCache);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) updateRestrictionCache();
});
setInterval(() => {
  if (!document.hidden) updateRestrictionCache();
}, 60000);
updateRestrictionCache();
