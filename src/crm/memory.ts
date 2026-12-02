import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Deal, NewDeal } from "../types.js";
import type { CrmStore } from "./store.js";

/** Keeps deals in a plain array. Used by the tests. */
export class MemoryCrm implements CrmStore {
  constructor(protected deals: Deal[] = []) {}

  async create(deal: NewDeal): Promise<Deal> {
    const full: Deal = { ...deal, id: randomUUID().slice(0, 8), createdAt: new Date().toISOString() };
    this.deals.push(full);
    this.persist();
    return { ...full };
  }

  async get(id: string): Promise<Deal | null> {
    const d = this.deals.find((x) => x.id === id);
    return d ? { ...d } : null;
  }

  async update(id: string, patch: Partial<NewDeal>): Promise<Deal> {
    const i = this.deals.findIndex((x) => x.id === id);
    if (i < 0) throw new Error(`Deal ${id} not found`);
    this.deals[i] = { ...this.deals[i], ...patch };
    this.persist();
    return { ...this.deals[i] };
  }

  async findByDomain(domain: string): Promise<Deal[]> {
    return this.deals.filter((d) => d.customerDomain === domain).map((d) => ({ ...d }));
  }

  async findByPartner(partnerId: string): Promise<Deal[]> {
    return this.deals.filter((d) => d.partnerId === partnerId).map((d) => ({ ...d }));
  }

  async findByStatus(status: Deal["status"]): Promise<Deal[]> {
    return this.deals.filter((d) => d.status === status).map((d) => ({ ...d }));
  }

  /** Overridden by JsonFileCrm. */
  protected persist(): void {}
}

/**
 * Same as MemoryCrm, but reads/writes a JSON file on every call.
 * That lets two server processes (the partner's Claude and the vendor's Claude)
 * share one demo database without needing HubSpot.
 */
export class JsonFileCrm extends MemoryCrm {
  constructor(private path: string) {
    super([]);
  }

  private load(): void {
    this.deals = existsSync(this.path) ? (JSON.parse(readFileSync(this.path, "utf8")) as Deal[]) : [];
  }

  protected override persist(): void {
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(this.deals, null, 2));
  }

  override async create(deal: NewDeal) { this.load(); return super.create(deal); }
  override async get(id: string) { this.load(); return super.get(id); }
  override async update(id: string, patch: Partial<NewDeal>) { this.load(); return super.update(id, patch); }
  override async findByDomain(domain: string) { this.load(); return super.findByDomain(domain); }
  override async findByPartner(partnerId: string) { this.load(); return super.findByPartner(partnerId); }
  override async findByStatus(status: Deal["status"]) { this.load(); return super.findByStatus(status); }
}
