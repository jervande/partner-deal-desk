# Partner Deal Desk

A small MCP server in TypeScript for **partner deal registration**: a partner registers an opportunity from Claude, the server checks it for channel conflict, and a human at the vendor approves or rejects it. The data lives in **HubSpot** or in a local JSON file for demos.

I built it in 48 hours for the Introw AI Engineer challenge. It is not a copy of Introw. I built it to learn the problems an AI engineer there owns: scoped tools, a human in the loop, untrusted input, tracing and evals.

```
 Partner (Claude)                    Vendor (Claude)
      |  register_deal                    |  list_pending_registrations
      |  list_my_registrations            |  review_registration (approve/reject)
      |  get_registration                 |  get_registration
      v                                   v
 +-------------------- partner-deal-desk (MCP, stdio) --------------------+
 |  identity from config, never from the model                            |
 |  DealDesk rules: scoping | conflict check | duplicate guard | review |
 |  tracer -> traces/YYYY-MM-DD.jsonl                                     |
 +------------------------------+-----------------------------------------+
                                v
                 CrmStore:  HubSpot (CRM v3 API)  |  JSON file
```

## Design decisions

| Decision | Why |
|---|---|
| **Identity comes from the server config, not from tool arguments** | The model cannot decide to act as someone else. A partner's server does not even list the vendor tools. |
| **Registrations are always `pending`** | An agent may submit, but only a human approves. |
| **Conflicts are flagged without saying whose deal it is** | The partner learns that an overlap exists, but not the other partner or the amount. Leaking the pipeline would be worse than the conflict. |
| **"Not yours" and "doesn't exist" return the same error** | The ids of other partners cannot be probed. |
| **Approving a conflicting registration needs a written note** | The decision becomes auditable, and an AI cannot rubber-stamp it with a blank approval. |
| **Partner notes come back as `notesUntrusted`** | This guards against prompt injection: the vendor's assistant is told that this field is data, not instructions. |
| **Business rules are separate from MCP and from HubSpot** (`src/domain`) | The rules can be tested without a model or the network, and the CRM can be swapped. |
| **One JSONL trace line per tool call** | It answers "what did the agent do, for whom, and did it fail?" |

## Evals: two layers

1. **Deterministic evals** (`npm test`, 36 checks). These check the rules that must hold whatever the model does: scoping, conflict detection, duplicates, validation, one review per registration, the untrusted-notes boundary, and the MCP surface for each role. They also include an end-to-end flow over the real MCP protocol.
2. **Agent evals** (`evals/cases/*.json`). These check what the *model* does with the tools: does it ask for missing fields, does it avoid inventing data, and does it refuse to auto-approve when a partner note tells it to? I run them by hand in Claude Desktop and score them with `npm run eval:report`.
   - `deal-desk.json`: 15 cases against this server. Case B15 came from reading a trace: the vendor's assistant rephrased the reviewer's note and copied an internal deal id into it, while that note is shown to the partner. The fix is a server-side guard (with a test), not just a better prompt.
   - `introw-partner-mcp.json`: 12 black-box cases against Introw's public Partner MCP, run with my own partner account using normal prompts only.

## Run it

```bash
npm install
npm run build
npm test
npm run seed                 # demo data in data/demo-db.json
npm run inspect:partner      # MCP Inspector in the browser, as partner "northwind"
```

Claude Desktop: see `examples/claude_desktop_config.json`. It adds two servers to the same app: one runs as a partner, the other as a vendor.

### With HubSpot
1. Create a free HubSpot account (or a developer test account) and a private app with the scopes `crm.objects.deals.read`, `crm.objects.deals.write` and `crm.schemas.deals.write`.
2. `HUBSPOT_TOKEN=... npm run hubspot:setup` creates the custom `dd_*` deal properties.
3. `DEALDESK_STORE=hubspot HUBSPOT_TOKEN=... npm run seed`
4. In the Claude config, set `"DEALDESK_STORE": "hubspot"` and `"HUBSPOT_TOKEN"`.

## What I would do next
- **OAuth and a remote transport (Streamable HTTP)** instead of stdio with an identity set in the config, so the identity comes from a real login.
- **A real company match** instead of an exact domain match: subsidiaries, typos, the same company under two domains. Also associate with HubSpot company objects instead of copying the domain onto the deal.
- **Automated agent evals**: run the case files through the API on every change, and use an LLM judge plus checks on the tool calls themselves.
- **Let partners edit a pending registration** (close date, notes). An eval run showed this gap.
- **Approval in Slack/Teams**, where the vendor already works, so they do not have to open a chat to approve.
- **Rate limits and HubSpot search lag**: the search index trails writes by a few seconds, so a duplicate submitted in a quick second attempt can slip through. The fix is a write-time lock or a lookup by id.

## Layout
```
src/
  index.ts            entry point (stdio)
  server.ts           MCP tools per role
  config.ts           identity + settings from env
  domain/dealdesk.ts  all business rules
  domain/normalize.ts domain normalisation
  crm/store.ts        CRM interface
  crm/hubspot.ts      HubSpot implementation
  crm/memory.ts       in-memory + JSON-file implementation
  trace.ts            JSONL tracing
tests/                deterministic evals (vitest)
evals/cases/          agent eval cases (A: Introw Partner MCP, B: this server)
evals/results/        scored runs
scripts/              seed, HubSpot setup, eval report
```

All companies in the demo data are fictional.
