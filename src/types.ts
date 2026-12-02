/**
 * Shared types for Partner Deal Desk.
 *
 * A "deal" is one record in the vendor's CRM. It is either a deal the vendor's
 * own sales team found ("direct") or a registration submitted by a partner.
 */

export type RegistrationStatus = "direct" | "pending" | "approved" | "rejected";

export interface Deal {
  id: string;
  /** null for the vendor's own (direct) deals. */
  partnerId: string | null;
  customerName: string;
  /** Normalised domain, e.g. "acme.com". Used for the channel-conflict check. */
  customerDomain: string;
  amountEur: number;
  expectedCloseDate: string | null;
  status: RegistrationStatus;
  /** Ids of other active deals for the same customer, found at registration time. */
  conflictWith: string[];
  /** Free text written by the partner. Untrusted input. */
  notes: string;
  reviewedBy: string | null;
  reviewNote: string | null;
  createdAt: string;
}

export type NewDeal = Omit<Deal, "id" | "createdAt">;

/** Who is calling the server. Set once at startup, never chosen by the model. */
export type Identity =
  | { role: "partner"; partnerId: string }
  | { role: "vendor"; userId: string };
