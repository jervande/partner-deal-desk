/**
 * Turns whatever the user/model typed into a comparable company domain.
 *   "https://www.Acme.com/pricing" -> "acme.com"
 *   "sales@acme.com"               -> "acme.com"
 * Returns null when it does not look like a domain at all.
 */
export function normalizeDomain(input: string): string | null {
  let s = input.trim().toLowerCase();
  if (s.includes("@")) s = s.split("@").pop() ?? "";
  s = s.replace(/^[a-z]+:\/\//, ""); // strip protocol
  s = s.split(/[/?#]/)[0]; // strip path, query, fragment
  s = s.replace(/:\d+$/, ""); // strip port
  s = s.replace(/^www\./, "");
  s = s.replace(/\.$/, "");
  const valid = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
  return valid.test(s) ? s : null;
}
