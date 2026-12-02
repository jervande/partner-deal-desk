import type { Deal, NewDeal } from "../types.js";

/**
 * The only thing the business logic knows about the CRM.
 * Two implementations: an in-memory/JSON-file store (demo + tests) and HubSpot.
 * Swapping the store never changes the rules in dealdesk.ts.
 */
export interface CrmStore {
  create(deal: NewDeal): Promise<Deal>;
  get(id: string): Promise<Deal | null>;
  update(id: string, patch: Partial<NewDeal>): Promise<Deal>;
  findByDomain(domain: string): Promise<Deal[]>;
  findByPartner(partnerId: string): Promise<Deal[]>;
  findByStatus(status: Deal["status"]): Promise<Deal[]>;
}
