# n8n-nodes-zolt

n8n nodes for Zolt: check a post's claims against the business's own material, save drafts,
send them to a person to approve, and start a workflow when a person approves. Workflows can
check, draft, submit and listen. Only a person approves, in Zolt: there is no approve or publish
operation.

Two nodes:
- **Zolt**: the operations below.
- **Zolt Trigger**: starts a workflow when a person approves a post (or, if you pick them, when
  changes are requested, a post is sent for approval or a post is taken back).

The node calls Zolt's REST API (`/api/v1`), which is on the **Studio plan** and above.
On other paid plans, n8n's MCP Client Tool node can reach Zolt's MCP server
(`https://app.getzolt.ai/api/mcp`) with the same key (not tested yet).

## Credentials

1. In Zolt, open Settings → AI assistants & API and click + New key. It is shown once.
2. In n8n, add a **Zolt API** credential and paste the key. Leave the Zolt URL as
   `https://app.getzolt.ai`. **Test** makes a free, read-only call.

A test key (`ci_test_…`) works only on Zolt's Agent test board: checks are simulated and
posts never go out. Good for building a workflow.

## Operations

| Operation | What it does | Credits |
|---|---|---|
| Check Draft | Every claim backed / not backed / unclear, with the quote; PASS or FLAG | standard content check |
| Check URL | The same for a public https page | standard content check (none if the page can't be read) |
| Create Draft | Save a post, optionally for accounts at a time on the business's clock | content check unless Auto Check is off |
| Submit for Approval | Send a draft to a person to approve | free (a check first if the text wasn't checked) |
| Withdraw Submission | Take back this key's own submission | free |
| Get Approval Status | Review state and recent approval history | free |
| List Businesses | The key's business, time zone and boards | free |
| List Accounts | Connected social accounts and whether posting is on | free |
| List Posts | Posts by state and date, 50 per page | free |
| Get Post Results | Views, likes, comments, shares, saves, reach, clicks where the network shares them | free |
| Cancel Scheduled Post | Stop a post that hasn't gone out (held, never deleted) | free |

Set **Idempotency Key** on checks and drafts so an n8n retry is never charged or created twice.

## Zolt Trigger

Starts the workflow when a person approves a post in Zolt. Pick the events under **Events**
(default: Post Approved, Zolt's `approval.approved` event).

- **Activating** the workflow subscribes n8n's production webhook URL with
  `POST /api/v1/webhooks`; Zolt answers with the endpoint id and a signing secret, which the node
  keeps. **Deactivating** removes it with `DELETE /api/v1/webhooks/{id}`. The endpoint also shows
  in Zolt's Settings, where the owner can remove it.
- Every delivery's `X-Zolt-Signature` is checked against that secret, and a signature older than
  five minutes is refused. Anything unsigned gets a 401 and starts nothing.
- The workflow gets one item: `event`, `event_id`, `created_at`, `business_id`, `test`, plus the
  post's fields (`tile_id`, `tile_title`, `board_id`, `from`, `to`, `actor`, `comment`, …).
- Events from Zolt's Agent test board are marked `test` and are ignored unless
  **Include Test Events** is on.
- Needs: a regular key (not a test key, not limited to one board), an https webhook URL, and
  Zolt's REST webhooks switched on for the account. While that is off, activating fails with a
  404 message; use n8n's Webhook node with an endpoint added in Zolt's Settings instead.

## Install

In n8n (self-hosted): Settings → Community Nodes → Install, and enter `n8n-nodes-zolt`.

## Compatibility

Built with n8n's node tooling (`@n8n/node-cli`), n8n nodes API version 1. No runtime
dependencies.

## Resources

- Zolt API: https://getzolt.ai/developers/api
- n8n community nodes: https://docs.n8n.io/integrations/community-nodes/

## License

MIT
