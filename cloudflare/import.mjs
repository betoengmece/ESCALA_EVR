import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [backupPath, workerUrl] = process.argv.slice(2);
const accessCode = process.env.ESCALA_D1_ADMIN_CODE;

if (!backupPath || !workerUrl || !accessCode) {
  throw new Error("Informe o arquivo de backup, a URL do Worker e a variável ESCALA_D1_ADMIN_CODE.");
}
const endpoint = new URL(workerUrl);
if (endpoint.protocol !== "https:" && endpoint.hostname !== "localhost") {
  throw new Error("A URL do Worker precisa usar HTTPS.");
}
const backup = JSON.parse(await readFile(backupPath, "utf8"));
const state = backup.state;
if (!Array.isArray(state?.people) || !state.people.length) throw new Error("O arquivo não contém uma escala válida.");

async function request(action, payload) {
  const url = new URL(endpoint);
  if (action) url.searchParams.set("action", action);
  const response = await fetch(url, {
    method: payload ? "POST" : "GET",
    headers: { Authorization: `Bearer ${accessCode}`, "Content-Type": "application/json" },
    body: payload && JSON.stringify(payload),
    signal: AbortSignal.timeout(30000),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`);
  return result;
}

try {
  const current = await request("load");
  if (!current.exists) await request(null, { action: "import", version: backup.version, state });
  const imported = await request("load");
  try {
    assert.deepEqual(imported.state, state);
  } catch {
    throw new Error("A conferência encontrou diferenças entre o D1 e o arquivo de backup.");
  }
  console.log(`D1 conferido na versão ${imported.version}. ${state.people.length} pessoas, ${Object.keys(state.assignments).length} dias de escala, ${state.restrictions.length} restrições e ${state.holidays.length} feriados.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
