import type { Deal, NewDeal } from "../types.js";
import type { CrmStore } from "./store.js";

/**
 * Stores registrations as HubSpot deals, using the CRM v3 REST API.
 * Our own fields live in custom deal properties prefixed "dd_" (created by scripts/hubspot-setup.ts).
 *
 * Note: HubSpot's search index lags a few seconds behind writes, so a deal you just
 * created may not show up in a search immediately.
 */
export const CUSTOM_PROPERTIES = [
  { name: "dd_partner_id", label: "Deal Desk: partner id" },
  { name: "dd_customer_name", label: "Deal Desk: customer name" },
  { name: "dd_customer_domain", label: "Deal Desk: customer domain" },
  { name: "dd_registration_status", label: "Deal Desk: registration status" },
  { name: "dd_conflict_with", label: "Deal Desk: conflicting deal ids" },
  { name: "dd_notes", label: "Deal Desk: partner notes" },
  { name: "dd_expected_close", label: "Deal Desk: expected close date" },
  { name: "dd_reviewed_by", label: "Deal Desk: reviewed by" },
  { name: "dd_review_note", label: "Deal Desk: review note" },
] as const;

const PROPS = ["dealname", "amount", "createdate", ...CUSTOM_PROPERTIES.map((p) => p.name)];

type HsDeal = { id: string; properties: Record<string, string | null> };

export class HubSpotCrm implements CrmStore {
  private base = "https://api.hubapi.com";

  constructor(private token: string) {
    if (!token) throw new Error("HUBSPOT_TOKEN is empty");
  }

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(this.base + path, {
      method,
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(`HubSpot ${method} ${path} failed: ${res.status} ${await res.text()}`);
    }
    return (await res.json()) as T;
  }

  private toProps(d: Partial<NewDeal>): Record<string, string> {
    const p: Record<string, string> = {};
    if (d.customerName !== undefined) {
      p.dd_customer_name = d.customerName;
      p.dealname = `${d.customerName} (partner registration)`;
    }
    if (d.partnerId !== undefined) p.dd_partner_id = d.partnerId ?? "";
    if (d.customerDomain !== undefined) p.dd_customer_domain = d.customerDomain;
    if (d.amountEur !== undefined) p.amount = String(d.amountEur);
    if (d.status !== undefined) p.dd_registration_status = d.status;
    if (d.conflictWith !== undefined) p.dd_conflict_with = d.conflictWith.join(",");
    if (d.notes !== undefined) p.dd_notes = d.notes;
    if (d.expectedCloseDate !== undefined) p.dd_expected_close = d.expectedCloseDate ?? "";
    if (d.reviewedBy !== undefined) p.dd_reviewed_by = d.reviewedBy ?? "";
    if (d.reviewNote !== undefined) p.dd_review_note = d.reviewNote ?? "";
    return p;
  }

  private fromHs(h: HsDeal): Deal {
    const p = h.properties;
    return {
      id: h.id,
      partnerId: p.dd_partner_id || null,
      customerName: p.dd_customer_name ?? p.dealname ?? "",
      customerDomain: p.dd_customer_domain ?? "",
      amountEur: Number(p.amount ?? 0),
      expectedCloseDate: p.dd_expected_close || null,
      status: (p.dd_registration_status as Deal["status"]) || "direct",
      conflictWith: p.dd_conflict_with ? p.dd_conflict_with.split(",").filter(Boolean) : [],
      notes: p.dd_notes ?? "",
      reviewedBy: p.dd_reviewed_by || null,
      reviewNote: p.dd_review_note || null,
      createdAt: p.createdate ?? "",
    };
  }

  async create(deal: NewDeal): Promise<Deal> {
    const props: Record<string, string> = {
      ...this.toProps(deal),
      // Every HubSpot deal needs a pipeline and a stage; these are the defaults of a new portal.
      pipeline: "default",
      dealstage: "appointmentscheduled",
    };
    if (deal.partnerId === null) props.dealname = `${deal.customerName} (direct)`;
    const h = await this.request<HsDeal>("POST", "/crm/v3/objects/deals", { properties: props });
    return this.fromHs({ id: h.id, properties: { ...h.properties, ...props } });
  }

  async get(id: string): Promise<Deal | null> {
    try {
      const h = await this.request<HsDeal>(
        "GET",
        `/crm/v3/objects/deals/${encodeURIComponent(id)}?properties=${PROPS.join(",")}`,
      );
      return this.fromHs(h);
    } catch (e) {
      if (String(e).includes(" 404 ")) return null;
      throw e;
    }
  }

  async update(id: string, patch: Partial<NewDeal>): Promise<Deal> {
    await this.request("PATCH", `/crm/v3/objects/deals/${encodeURIComponent(id)}`, {
      properties: this.toProps(patch),
    });
    const d = await this.get(id);
    if (!d) throw new Error(`Deal ${id} not found after update`);
    return d;
  }

  private async search(propertyName: string, value: string): Promise<Deal[]> {
    const r = await this.request<{ results: HsDeal[] }>("POST", "/crm/v3/objects/deals/search", {
      filterGroups: [{ filters: [{ propertyName, operator: "EQ", value }] }],
      properties: PROPS,
      limit: 100,
    });
    return r.results.map((h) => this.fromHs(h));
  }

  findByDomain(domain: string) { return this.search("dd_customer_domain", domain); }
  findByPartner(partnerId: string) { return this.search("dd_partner_id", partnerId); }
  findByStatus(status: Deal["status"]) { return this.search("dd_registration_status", status); }
}
