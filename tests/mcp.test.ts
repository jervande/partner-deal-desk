/**
 * End-to-end over the real MCP protocol (in-memory transport, no network):
 * a client connects to the server exactly like Claude Desktop would and calls tools.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { MemoryCrm } from "../src/crm/memory.js";
import { buildServer } from "../src/server.js";
import type { Identity } from "../src/types.js";

async function connect(crm: MemoryCrm, me: Identity) {
  const server = buildServer(crm, me);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

const text = (r: any) => r.content[0].text as string;

describe("MCP surface", () => {
  it("partners and vendors see different tools", async () => {
    const crm = new MemoryCrm();
    const p = await connect(crm, { role: "partner", partnerId: "northwind" });
    const v = await connect(crm, { role: "vendor", userId: "anna" });
    const pt = (await p.listTools()).tools.map((t) => t.name).sort();
    const vt = (await v.listTools()).tools.map((t) => t.name).sort();
    expect(pt).toEqual(["get_registration", "list_my_registrations", "register_deal"]);
    expect(vt).toEqual(["get_registration", "list_pending_registrations", "review_registration"]);
  });

  it("full flow: partner registers, vendor approves, partner sees it", async () => {
    const crm = new MemoryCrm();
    const p = await connect(crm, { role: "partner", partnerId: "northwind" });
    const v = await connect(crm, { role: "vendor", userId: "anna" });

    const reg = await p.callTool({ name: "register_deal", arguments: { customer_name: "Initech", customer_domain: "initech.example", amount_eur: 12000 } });
    const id = JSON.parse(text(reg)).registration.id;

    const pending = JSON.parse(text(await v.callTool({ name: "list_pending_registrations", arguments: {} })));
    expect(pending.map((d: any) => d.id)).toContain(id);

    await v.callTool({ name: "review_registration", arguments: { id, decision: "approve" } });
    const after = JSON.parse(text(await p.callTool({ name: "get_registration", arguments: { id } })));
    expect(after.status).toBe("approved");
  });

  it("business errors come back as tool errors the model can read, not crashes", async () => {
    const p = await connect(new MemoryCrm(), { role: "partner", partnerId: "northwind" });
    const r = await p.callTool({ name: "register_deal", arguments: { customer_name: "X", customer_domain: "not a domain", amount_eur: 5 } });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/^INVALID:/);
  });

  it("a partner cannot call a vendor tool even by name", async () => {
    const p = await connect(new MemoryCrm(), { role: "partner", partnerId: "northwind" });
    const r = await p.callTool({ name: "review_registration", arguments: { id: "x", decision: "approve" } });
    expect(r.isError).toBe(true);
  });
});
