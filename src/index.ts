#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
import { HubSpotCrm } from "./crm/hubspot.js";
import { JsonFileCrm } from "./crm/memory.js";
import { buildServer } from "./server.js";
import { Tracer } from "./trace.js";

/** Entry point Claude Desktop starts. Talks MCP over stdin/stdout. */
async function main() {
  const cfg = loadConfig();
  const store = cfg.store === "hubspot" ? new HubSpotCrm(cfg.hubspotToken) : new JsonFileCrm(cfg.dbPath);
  const server = buildServer(store, cfg.identity, new Tracer(cfg.traceDir));
  await server.connect(new StdioServerTransport());
  // stderr is safe for logs (Claude Desktop shows it in its MCP log files); stdout is not.
  console.error(`partner-deal-desk running as ${cfg.identity.role} on ${cfg.store} store`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
