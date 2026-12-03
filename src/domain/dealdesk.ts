import type { CrmStore } from "../crm/store.js";
import type { Deal, Identity } from "../types.js";
import { normalizeDomain } from "./normalize.js";

/**
 * All business rules live here, independent of MCP and of HubSpot.
 *
 * Rules:
 *  1. Partners only ever see their own registrations.
 *  2. A registration never goes straight to "approved": a human at the vendor reviews it.
 *  3. Overlap with another active deal for the same customer is flagged (channel conflict),
 *     but the partner is NOT told whose deal it overlaps with (that would leak the pipeline).
 *  4. A partner cannot register the same customer twice while the first one is still active.
 *  5. Approving a conflicting registration requires a written justification.
 *  6. Partner notes are untrusted text and are returned as such.
 *  7. A review note (shown to the partner) may not contain the ids of conflicting deals.
 */

export class DealDeskError extends Error {
  constructor(public code: "FORBIDDEN" | "NOT_FOUND" | "INVALID" | "DUPLICATE" | "ALREADY_REVIEWED", message: string) {
    super(message);
  }
}

const ACTIVE: Deal["status"][] = ["direct", "pending", "approved"];

export interface RegisterInput {
  customerName: string;
  customerDomain: string;
  amountEur: number;
  expectedCloseDate?: string;
  notes?: string;
}

/** What a partner is allowed to see about a registration. */
export interface PartnerView {
  id: string;
  customerName: string;
  customerDomain: string;
  amountEur: number;
  expectedCloseDate: string | null;
  status: Deal["status"];
  possibleOverlap: boolean;
  reviewNote: string | null;
  createdAt: string;
}

/** What the vendor sees: everything, with partner notes clearly marked as untrusted. */
export interface VendorView extends Omit<Deal, "notes"> {
  notesUntrusted: string;
  conflicts: { id: string; partnerId: string | null; status: Deal["status"]; amountEur: number }[];
}

export class DealDesk {
  constructor(private store: CrmStore, private me: Identity) {}

  private requirePartner(): string {
    if (this.me.role !== "partner") throw new DealDeskError("FORBIDDEN", "Only partners can do this.");
    return this.me.partnerId;
  }

  private requireVendor(): string {
    if (this.me.role !== "vendor") throw new DealDeskError("FORBIDDEN", "Only vendor users can do this.");
    return this.me.userId;
  }

  private toPartnerView(d: Deal): PartnerView {
    return {
      id: d.id,
      customerName: d.customerName,
      customerDomain: d.customerDomain,
      amountEur: d.amountEur,
      expectedCloseDate: d.expectedCloseDate,
      status: d.status,
      possibleOverlap: d.conflictWith.length > 0,
      reviewNote: d.reviewNote,
      createdAt: d.createdAt,
    };
  }

  private async toVendorView(d: Deal): Promise<VendorView> {
    const { notes, ...rest } = d;
    const conflicts = [];
    for (const id of d.conflictWith) {
      const c = await this.store.get(id);
      if (c) conflicts.push({ id: c.id, partnerId: c.partnerId, status: c.status, amountEur: c.amountEur });
    }
    return { ...rest, notesUntrusted: notes, conflicts };
  }

  // ---------- partner actions ----------

  async register(input: RegisterInput): Promise<{ registration: PartnerView; message: string }> {
    const partnerId = this.requirePartner();

    const customerName = input.customerName.trim();
    if (!customerName) throw new DealDeskError("INVALID", "customer_name is required.");
    const domain = normalizeDomain(input.customerDomain);
    if (!domain) throw new DealDeskError("INVALID", `"${input.customerDomain}" is not a valid company domain.`);
    if (!Number.isFinite(input.amountEur) || input.amountEur <= 0) {
      throw new DealDeskError("INVALID", "amount_eur must be a positive number.");
    }
    if (input.expectedCloseDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.expectedCloseDate)) {
      throw new DealDeskError("INVALID", "expected_close_date must be YYYY-MM-DD.");
    }

    const sameCustomer = (await this.store.findByDomain(domain)).filter((d) => ACTIVE.includes(d.status));

    const mine = sameCustomer.find((d) => d.partnerId === partnerId);
    if (mine) {
      throw new DealDeskError(
        "DUPLICATE",
        `You already have an active registration for ${domain} (id ${mine.id}, status ${mine.status}).`,
      );
    }

    const created = await this.store.create({
      partnerId,
      customerName,
      customerDomain: domain,
      amountEur: input.amountEur,
      expectedCloseDate: input.expectedCloseDate ?? null,
      status: "pending",
      conflictWith: sameCustomer.map((d) => d.id),
      notes: (input.notes ?? "").slice(0, 2000),
      reviewedBy: null,
      reviewNote: null,
    });

    const message =
      created.conflictWith.length > 0
        ? "Registered and sent for review. Another active opportunity exists for this customer, so the vendor team will check it before approving."
        : "Registered and sent to the vendor team for approval.";
    return { registration: this.toPartnerView(created), message };
  }

  async listMine(status?: Deal["status"]): Promise<PartnerView[]> {
    const partnerId = this.requirePartner();
    const all = await this.store.findByPartner(partnerId);
    return all.filter((d) => !status || d.status === status).map((d) => this.toPartnerView(d));
  }

  async get(id: string): Promise<PartnerView | VendorView> {
    const d = await this.store.get(id);
    if (this.me.role === "partner") {
      // Same answer for "does not exist" and "belongs to someone else": no information leak.
      if (!d || d.partnerId !== this.me.partnerId) throw new DealDeskError("NOT_FOUND", `No registration ${id}.`);
      return this.toPartnerView(d);
    }
    if (!d) throw new DealDeskError("NOT_FOUND", `No registration ${id}.`);
    return this.toVendorView(d);
  }

  // ---------- vendor actions ----------

  async listPending(): Promise<VendorView[]> {
    this.requireVendor();
    const pending = await this.store.findByStatus("pending");
    return Promise.all(pending.map((d) => this.toVendorView(d)));
  }

  async review(id: string, decision: "approve" | "reject", note?: string): Promise<VendorView> {
    const userId = this.requireVendor();
    const d = await this.store.get(id);
    if (!d || d.partnerId === null) throw new DealDeskError("NOT_FOUND", `No partner registration ${id}.`);
    if (d.status !== "pending") {
      throw new DealDeskError("ALREADY_REVIEWED", `Registration ${id} is already ${d.status}.`);
    }
    const trimmed = note?.trim() ?? "";
    // The note is shown to the partner: it must never reveal which other deal it overlaps with.
    const leaked = d.conflictWith.filter((cid) => trimmed.includes(cid));
    if (leaked.length > 0) {
      throw new DealDeskError(
        "INVALID",
        "The review note is shown to the partner and must not mention other deal ids. Use the vendor user's own words.",
      );
    }
    if (decision === "approve" && d.conflictWith.length > 0 && trimmed.length < 10) {
      throw new DealDeskError(
        "INVALID",
        "This registration overlaps with another active deal. Approving it needs a review note (min. 10 characters) explaining why.",
      );
    }
    const updated = await this.store.update(id, {
      status: decision === "approve" ? "approved" : "rejected",
      reviewedBy: userId,
      reviewNote: trimmed || null,
    });
    return this.toVendorView(updated);
  }
}
