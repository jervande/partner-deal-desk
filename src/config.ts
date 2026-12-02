import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Identity } from "./types.js";

/** Project root, so paths work no matter which folder Claude Desktop starts us in. */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Known partners. In a real product this comes from the database + OAuth login. */
export const PARTNERS: Record<string, string> = {
  northwind: "Northwind Consulting (reseller)",
  bluepeak: "BluePeak Partners (referral partner)",
};

export interface Config {
  identity: Identity;
  store: "file" | "hubspot";
  hubspotToken: string;
  dbPath: string;
  traceDir: string;
}

/**
 * Identity comes from the environment that the person who installs the server sets,
 * never from tool arguments. The model cannot "decide" to be the vendor.
 */
export function loadConfig(env = process.env): Config {
  const role = env.DEALDESK_ROLE;
  const actor = env.DEALDESK_ACTOR ?? "";
  let identity: Identity;
  if (role === "partner") {
    if (!PARTNERS[actor]) {
      throw new Error(`Unknown partner "${actor}". Known: ${Object.keys(PARTNERS).join(", ")}`);
    }
    identity = { role: "partner", partnerId: actor };
  } else if (role === "vendor") {
    if (!actor) throw new Error("DEALDESK_ACTOR (vendor user, e.g. an email) is required");
    identity = { role: "vendor", userId: actor };
  } else {
    throw new Error('DEALDESK_ROLE must be "partner" or "vendor"');
  }

  const store = env.DEALDESK_STORE === "hubspot" ? "hubspot" : "file";
  return {
    identity,
    store,
    hubspotToken: env.HUBSPOT_TOKEN ?? "",
    dbPath: env.DEALDESK_DB ?? join(ROOT, "data", "demo-db.json"),
    traceDir: env.DEALDESK_TRACES ?? join(ROOT, "traces"),
  };
}
