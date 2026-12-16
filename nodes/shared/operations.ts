import type { INodeProperties, JsonObject, JsonValue, NodeParameterValueType } from "n8n-workflow";

/**
 * What the Zolt node can do, as one table. Each operation is a call to
 * Zolt's public REST API (/api/v1, the twins of the MCP tools), so the node,
 * the MCP server and the CLI behave the same.
 *
 * There is deliberately no approve or publish operation: a person approves
 * in Zolt. Submit sends a draft to that person; nothing here can skip them.
 */

export type FieldType = "string" | "number" | "boolean" | "options" | "list";

export interface Field {
  /** n8n parameter name. */
  name: string;
  label: string;
  /** Name in the API (body key, query key, or path placeholder). */
  key: string;
  in: "path" | "query" | "body";
  kind: FieldType;
  description: string;
  placeholder?: string;
  rows?: number;
  choices?: Array<{ name: string; value: string }>;
}

export interface Operation {
  value: string;
  name: string;
  action: string;
  description: string;
  method: "GET" | "POST";
  /** With :placeholders for path fields. */
  path: string;
  required: Field[];
  optional: Field[];
}

const boardId: Field = { name: "boardId", label: "Board ID", key: "board_id", in: "body", kind: "string", description: "Which board's material to use (from List Businesses). A board-scoped key uses its own board." };
const idempotencyKey: Field = { name: "idempotencyKey", label: "Idempotency Key", key: "idempotency_key", in: "body", kind: "string", description: "Any unique string. A retry with the same key is never charged or created twice." };
const tileIdPath: Field = { name: "tileId", label: "Draft (Tile) ID", key: "tileId", in: "path", kind: "string", description: "The draft's ID, from Create Draft (tile_id)." };

export const OPERATIONS: Operation[] = [
  {
    value: "checkDraft",
    name: "Check Draft",
    action: "Check a draft's claims",
    description: "Check every claim in a draft against the business's own material (uses standard content-check credits). Returns PASS or FLAG with the quote that backs each claim.",
    method: "POST",
    path: "/api/v1/checks",
    required: [{ name: "text", label: "Text", key: "text", in: "body", kind: "string", rows: 6, description: "The draft, up to 8,000 characters." }],
    optional: [
      boardId,
      { name: "platforms", label: "Platforms", key: "platforms", in: "body", kind: "list", placeholder: "linkedin, instagram", description: "Comma-separated networks to check platform fit for." },
      { name: "sourceUrl", label: "Source URL", key: "source_url", in: "body", kind: "string", description: "An https page to use as extra reference material." },
      idempotencyKey,
    ],
  },
  {
    value: "checkUrl",
    name: "Check URL",
    action: "Check a web page's claims",
    description: "Read a public https page and check its claims against the business's material. Nothing is charged when the page can't be read.",
    method: "POST",
    path: "/api/v1/checks",
    required: [{ name: "url", label: "URL", key: "url", in: "body", kind: "string", placeholder: "https://example.com/offer", description: "A public https page." }],
    optional: [boardId, idempotencyKey],
  },
  {
    value: "createDraft",
    name: "Create Draft",
    action: "Create a draft",
    description: "Save a post as a draft, optionally for accounts at a time (on the business's clock). It is checked right away unless Auto Check is off. Nothing posts until a person approves it.",
    method: "POST",
    path: "/api/v1/drafts",
    required: [{ name: "text", label: "Text", key: "text", in: "body", kind: "string", rows: 6, description: "The post's text." }],
    optional: [
      { name: "title", label: "Title", key: "title", in: "body", kind: "string", description: "A short name for the draft in Zolt." },
      boardId,
      { name: "zoneId", label: "Zone ID", key: "zone_id", in: "body", kind: "string", description: "Put the draft in this zone of the board." },
      { name: "accountIds", label: "Account IDs", key: "account_ids", in: "body", kind: "list", description: "Comma-separated account IDs from List Accounts." },
      { name: "postAt", label: "Post At", key: "post_at", in: "body", kind: "string", placeholder: "2026-12-20T09:00", description: "YYYY-MM-DDTHH:mm on the business's clock, or ISO 8601 with an offset." },
      { name: "mediaIds", label: "Media IDs", key: "media_ids", in: "body", kind: "list", description: "Comma-separated media IDs already uploaded to Zolt." },
      { name: "autoCheck", label: "Auto Check", key: "auto_check", in: "body", kind: "boolean", description: "Check the text right away (standard content-check credits). On unless turned off." },
      idempotencyKey,
    ],
  },
  {
    value: "submitForApproval",
    name: "Submit for Approval",
    action: "Send a draft to a person to approve",
    description: "Send a draft to a person in Zolt to approve. The current text is checked first if it hasn't been. It never approves.",
    method: "POST",
    path: "/api/v1/drafts/:tileId/submit",
    required: [tileIdPath],
    optional: [
      { name: "comment", label: "Comment", key: "comment", in: "body", kind: "string", description: "A note for the person who approves." },
      { name: "requireCheck", label: "Require Check", key: "require_check", in: "body", kind: "boolean", description: "Check the current text first if it hasn't been (on unless turned off)." },
    ],
  },
  {
    value: "withdrawSubmission",
    name: "Withdraw Submission",
    action: "Take back a submitted draft",
    description: "Take back a draft this key sent for approval, so it can be fixed. Only this key's own submissions.",
    method: "POST",
    path: "/api/v1/drafts/:tileId/withdraw",
    required: [tileIdPath],
    optional: [{ name: "reason", label: "Reason", key: "reason", in: "body", kind: "string", description: "Why it was taken back." }],
  },
  {
    value: "getApprovalStatus",
    name: "Get Approval Status",
    action: "Get a draft's approval status",
    description: "A draft's review state and its recent approval history, newest first. Read-only.",
    method: "GET",
    path: "/api/v1/drafts/:tileId/approval",
    required: [tileIdPath],
    optional: [],
  },
  {
    value: "listBusinesses",
    name: "List Businesses",
    action: "List the key's business",
    description: "The business this key works for, its time zone and the boards the key can use",
    method: "GET",
    path: "/api/v1/businesses",
    required: [],
    optional: [],
  },
  {
    value: "listAccounts",
    name: "List Accounts",
    action: "List connected social accounts",
    description: "The connected social accounts and whether each is switched on for posting. Never passwords or tokens.",
    method: "GET",
    path: "/api/v1/accounts",
    required: [],
    optional: [{ name: "platform", label: "Platform", key: "platform", in: "query", kind: "string", placeholder: "linkedin", description: "Only this network." }],
  },
  {
    value: "listPosts",
    name: "List Posts",
    action: "List posts",
    description: "Posts by state and date (on the business's clock), newest first, up to 50 per page",
    method: "GET",
    path: "/api/v1/posts",
    required: [],
    optional: [
      { name: "boardId", label: "Board ID", key: "board_id", in: "query", kind: "string", description: "Only this board." },
      {
        name: "state",
        label: "State",
        key: "state",
        in: "query",
        kind: "options",
        description: "Only posts in this state.",
        choices: [
          { name: "Awaiting Review", value: "awaiting_review" },
          { name: "Ready", value: "ready" },
          { name: "Published", value: "published" },
          { name: "Failed", value: "failed" },
          { name: "Held", value: "held" },
        ],
      },
      { name: "from", label: "From", key: "from", in: "query", kind: "string", placeholder: "2026-12-01", description: "First day (YYYY-MM-DD, business's clock)." },
      { name: "to", label: "To", key: "to", in: "query", kind: "string", placeholder: "2026-12-31", description: "Last day (YYYY-MM-DD, business's clock)." },
      { name: "limit", label: "Limit", key: "limit", in: "query", kind: "number", description: "Up to 50." },
      { name: "cursor", label: "Cursor", key: "cursor", in: "query", kind: "string", description: "next_cursor from the previous page." },
    ],
  },
  {
    value: "getPostResults",
    name: "Get Post Results",
    action: "Get how posts did",
    description: "Views, likes, comments, shares, saves, reach and clicks where the network shares them, who approved each post and its check result",
    method: "GET",
    path: "/api/v1/posts/results",
    required: [],
    optional: [
      { name: "tileId", label: "Draft (Tile) ID", key: "tile_id", in: "query", kind: "string", description: "Every post of this draft." },
      { name: "postIds", label: "Post IDs", key: "post_ids", in: "query", kind: "list", description: "Up to 20 comma-separated post IDs." },
    ],
  },
  {
    value: "cancelScheduledPost",
    name: "Cancel Scheduled Post",
    action: "Cancel a scheduled post",
    description: "Stop a post that hasn't gone out yet. It is held, never deleted, and the person can bring it back in Zolt.",
    method: "POST",
    path: "/api/v1/posts/:postId/cancel",
    required: [{ name: "postId", label: "Post ID", key: "postId", in: "path", kind: "string", description: "From List Posts." }],
    optional: [{ name: "reason", label: "Reason", key: "reason", in: "body", kind: "string", description: "Why it was stopped." }],
  },
];

export function operation(value: string): Operation {
  const op = OPERATIONS.find((o) => o.value === value);
  if (!op) throw new Error(`Unknown operation "${value}".`);
  return op;
}

export interface BuiltRequest {
  method: "GET" | "POST";
  path: string;
  qs?: Record<string, string | number>;
  body?: JsonObject;
}

function present(v: unknown): boolean {
  return v !== undefined && v !== null && !(typeof v === "string" && v.trim() === "");
}

function convert(field: Field, raw: unknown): unknown {
  if (field.kind === "list") {
    const list = Array.isArray(raw) ? raw.map(String) : String(raw).split(",");
    return list.map((s) => s.trim()).filter(Boolean);
  }
  if (field.kind === "number") return Number(raw);
  if (field.kind === "boolean") return raw === true || raw === "true";
  return typeof raw === "string" ? raw.trim() : raw;
}

/**
 * The HTTP call for one item. `required` holds the operation's own parameters
 * (by n8n name); `extra` is the "Options" collection.
 */
export function buildRequest(opValue: string, required: Record<string, unknown>, extra: Record<string, unknown> = {}): BuiltRequest {
  const op = operation(opValue);
  let path = op.path;
  const qs: Record<string, string | number> = {};
  const body: JsonObject = {};
  const fields: Array<[Field, unknown]> = [...op.required.map((f): [Field, unknown] => [f, required[f.name]]), ...op.optional.map((f): [Field, unknown] => [f, extra[f.name]])];
  for (const [field, raw] of fields) {
    if (!present(raw)) {
      if (op.required.includes(field)) throw new Error(`${field.label} is required for ${op.name}.`);
      continue;
    }
    const value = convert(field, raw);
    if (field.in === "path") path = path.replace(`:${field.key}`, encodeURIComponent(String(value)));
    else if (field.in === "query") qs[field.key] = Array.isArray(value) ? value.join(",") : (value as string | number);
    else body[field.key] = value as JsonValue;
  }
  return {
    method: op.method,
    path,
    ...(Object.keys(qs).length ? { qs } : {}),
    ...(op.method === "POST" ? { body } : {}),
  };
}

/** `https://app.getzolt.ai/` → `https://app.getzolt.ai`. Only https (or localhost for local testing). */
export function normalizeBaseUrl(url: unknown): string {
  const trimmed = String(url ?? "").trim().replace(/\/+$/, "") || "https://app.getzolt.ai";
  if (!/^https:\/\//i.test(trimmed) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(trimmed)) {
    throw new Error("The Zolt URL must start with https://");
  }
  return trimmed;
}

function n8nType(t: FieldType): INodeProperties["type"] {
  return t === "list" ? "string" : t;
}

function defaultFor(f: Field): NodeParameterValueType {
  if (f.kind === "boolean") return true;
  if (f.kind === "number") return 50;
  if (f.kind === "options") return f.choices?.[0]?.value ?? "";
  return "";
}

function toProperty(f: Field): INodeProperties {
  return {
    displayName: f.label,
    name: f.name,
    type: n8nType(f.kind),
    default: defaultFor(f),
    description: f.description,
    ...(f.placeholder ? { placeholder: f.placeholder } : {}),
    ...(f.rows ? { typeOptions: { rows: f.rows } } : {}),
    ...(f.choices ? { options: f.choices } : {}),
  };
}

/** The node's parameters, generated from OPERATIONS so the UI and the calls never drift. */
export function nodeProperties(): INodeProperties[] {
  const props: INodeProperties[] = [
    {
      displayName: "Operation",
      name: "operation",
      type: "options",
      noDataExpression: true,
      default: "checkDraft",
      options: OPERATIONS.map((o) => ({ name: o.name, value: o.value, description: o.description, action: o.action })),
    },
  ];
  // One parameter per name: n8n shows it for every operation that needs it.
  const byName = new Map<string, { field: Field; ops: string[] }>();
  for (const op of OPERATIONS) {
    for (const f of op.required) {
      const entry = byName.get(f.name) ?? { field: f, ops: [] };
      entry.ops.push(op.value);
      byName.set(f.name, entry);
    }
  }
  for (const { field, ops } of byName.values()) {
    props.push({ ...toProperty(field), required: true, displayOptions: { show: { operation: ops } } });
  }
  for (const op of OPERATIONS) {
    if (!op.optional.length) continue;
    props.push({
      displayName: "Options",
      name: "options",
      type: "collection",
      placeholder: "Add Option",
      default: {},
      displayOptions: { show: { operation: [op.value] } },
      options: op.optional.map(toProperty),
    });
  }
  return props;
}
