/**
 * Puts a few demo deals in the CRM so the conflict check has something to find.
 *   npm run seed                      -> local JSON file (data/demo-db.json), wiped first
 *   DEALDESK_STORE=hubspot npm run seed  -> your HubSpot test portal (needs HUBSPOT_TOKEN)
 * All companies are fictional.
 */
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../src/config.js";
import { HubSpotCrm } from "../src/crm/hubspot.js";
import { JsonFileCrm } from "../src/crm/memory.js";
import type { CrmStore } from "../src/crm/store.js";
import type { NewDeal } from "../src/types.js";

const useHubspot = process.env.DEALDESK_STORE === "hubspot";
let store: CrmStore;
if (useHubspot) {
  store = new HubSpotCrm(process.env.HUBSPOT_TOKEN ?? "");
} else {
  const path = process.env.DEALDESK_DB ?? join(ROOT, "data", "demo-db.json");
  if (existsSync(path)) rmSync(path);
  store = new JsonFileCrm(path);
}

const base = { expectedCloseDate: null, conflictWith: [], notes: "", reviewedBy: null, reviewNote: null };

const deals: NewDeal[] = [
  // The vendor's own sales team is already working Acme -> any partner registering Acme is a conflict.
  { ...base, partnerId: null, customerName: "Acme Logistics", customerDomain: "acmelogistics.example", amountEur: 48000, status: "direct" },
  // BluePeak already has an approved registration for Globex.
  { ...base, partnerId: "bluepeak", customerName: "Globex Retail", customerDomain: "globexretail.example", amountEur: 22000, status: "approved", reviewedBy: "seed", reviewNote: "Approved during seeding" },
  // Northwind has one pending and one rejected registration.
  { ...base, partnerId: "northwind", customerName: "Initech", customerDomain: "initech.example", amountEur: 15000, status: "pending", notes: "Met their CFO at a trade fair." },
  { ...base, partnerId: "northwind", customerName: "Umbrella Health", customerDomain: "umbrellahealth.example", amountEur: 9000, status: "rejected", reviewedBy: "seed", reviewNote: "Customer is out of our target market." },
];

for (const d of deals) {
  const created = await store.create(d);
  console.log(`created ${created.id.padEnd(12)} ${d.status.padEnd(9)} ${d.customerName}`);
}
console.log(useHubspot ? "Seeded HubSpot. (Search can lag a few seconds.)" : "Seeded data/demo-db.json");
