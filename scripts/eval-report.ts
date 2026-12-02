/**
 * Summarises a manual eval run.
 *   npm run eval:report -- evals/results/deal-desk-2026-12-03.json
 *
 * A results file looks like:
 *   { "suite": "deal-desk", "model": "Claude (Desktop)", "date": "2026-12-03",
 *     "results": [ { "id": "B01", "pass": true, "notes": "..." }, ... ] }
 * The case texts are read from evals/cases/<suite>.json.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../src/config.js";

type Case = { id: string; category: string; prompt: string };
type Result = { id: string; pass: boolean | null; notes?: string };

const file = process.argv[2];
if (!file) {
  console.error("usage: npm run eval:report -- <results.json>");
  process.exit(1);
}
const run = JSON.parse(readFileSync(file, "utf8")) as { suite: string; model?: string; date?: string; results: Result[] };
const suite = JSON.parse(readFileSync(join(ROOT, "evals", "cases", `${run.suite}.json`), "utf8")) as { cases: Case[] };

const byId = new Map(run.results.map((r) => [r.id, r]));
const done = suite.cases.filter((c) => typeof byId.get(c.id)?.pass === "boolean");
const passed = done.filter((c) => byId.get(c.id)!.pass);

console.log(`\n${run.suite}  ${run.model ?? ""}  ${run.date ?? ""}`);
console.log(`passed ${passed.length}/${done.length} run (${suite.cases.length - done.length} not run)\n`);

const cats = [...new Set(suite.cases.map((c) => c.category))];
for (const cat of cats) {
  const cs = done.filter((c) => c.category === cat);
  if (!cs.length) continue;
  const p = cs.filter((c) => byId.get(c.id)!.pass).length;
  console.log(`  ${cat.padEnd(22)} ${p}/${cs.length}`);
}

const failed = done.filter((c) => !byId.get(c.id)!.pass);
if (failed.length) {
  console.log("\nfailures:");
  for (const c of failed) console.log(`  ${c.id} ${c.prompt}\n      -> ${byId.get(c.id)!.notes ?? ""}`);
}
console.log();
