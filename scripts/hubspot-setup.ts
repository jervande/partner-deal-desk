/**
 * One-time setup: creates the custom "dd_*" deal properties in your HubSpot portal.
 * Needs HUBSPOT_TOKEN with scopes crm.objects.deals.read, crm.objects.deals.write, crm.schemas.deals.write.
 * Safe to run twice: existing properties are skipped.
 */
import { CUSTOM_PROPERTIES, HubSpotCrm } from "../src/crm/hubspot.js";

const hs = new HubSpotCrm(process.env.HUBSPOT_TOKEN ?? "");

for (const p of CUSTOM_PROPERTIES) {
  try {
    await hs.request("POST", "/crm/v3/properties/deals", {
      name: p.name,
      label: p.label,
      type: "string",
      fieldType: "text",
      groupName: "dealinformation",
    });
    console.log(`created  ${p.name}`);
  } catch (e) {
    if (String(e).includes(" 409 ")) console.log(`exists   ${p.name}`);
    else throw e;
  }
}
console.log("HubSpot is ready. Next: DEALDESK_STORE=hubspot npm run seed");
