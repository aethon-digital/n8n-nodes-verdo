# n8n-nodes-verdo

An [n8n](https://n8n.io) community node for [Verdo](https://verdo.ink): structured team decisions with deadlines, routing and webhooks.

Use it when a workflow needs people to approve, pick or sign off on something, and the next step needs a structured result. **The workflow proposes; people decide.** No operation invites people, approves, rejects or settles a decision.

## Install

In n8n, go to **Settings > Community Nodes > Install** and enter `n8n-nodes-verdo`.

## Credentials

Create a **full-access** API key in Verdo (Settings > API keys). It starts with `vdok_`. Add a **Verdo API** credential in n8n and paste the key. The credential test checks the key and that the workspace is active.

## Operations

| Operation | What it does |
|---|---|
| Create Decision | Proposes a decision with 2-10 options. It invites nobody: it opens in the Verdo dashboard, and tags can route it to an approver configured in Verdo. With an idempotency key, a retry returns the same open decision. |
| Check Decision | Status, the chosen option (`outcome_option_label`), the approval level (`authorization.level`), votes per option, owner, link, request fingerprint. |
| List Decisions | Up to 25 decisions, filtered by title words, status, tags, source agent or notification status. Outputs one item per decision. |
| Search Past Decisions | Past decided decisions by title words, newest first. Outputs one item per decision. |
| Get Precedent | One past decision's record, with related decisions. |
| Cancel Decision | Withdraws a draft or open decision this key created. |
| Edit Decision | Revises a draft or open decision this key created. A change voids the votes cast so far. |

`outcome_option_label` is the option people chose. `outcome` is something else: the later review of how the decision turned out (`success`, `partial` or `failed`), empty until someone reviews it. In `authorization.level`, only `approval` means a person with the authority approved it; `preference` means it was decided by votes only.

Past decisions come with `execution_authorized: false`: they're records, not consent to repeat them.

The node can also be used as a tool by n8n's AI Agent node.

## Waiting for the result

Either poll with **Check Decision**, or subscribe an n8n **Webhook** node's production URL to a Verdo event (`decision.settled`, `decision.rejected`, `decision.cancelled`, `decision.expired`, `decision.escalated`):

```bash
curl -X POST https://verdo.ink/api/v1/webhooks/subscribe \
  -H "Authorization: Bearer $VERDO_API_KEY" -H "Content-Type: application/json" \
  -d '{"event_type":"decision.settled","url":"https://your-n8n.example/webhook/verdo"}'
```

Each delivery is signed (`X-Verdo-Signature`, an HMAC-SHA256 over `X-Verdo-Timestamp` and the body). The full API is at [verdo.ink/openapi.yaml](https://verdo.ink/openapi.yaml).

## Development

```bash
npm install
npm run build
node scripts/smoke.cjs   # runs every operation against a fake n8n context
```

## License

MIT
