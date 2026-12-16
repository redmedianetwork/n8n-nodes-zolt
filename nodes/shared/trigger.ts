import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The logic behind the "Zolt Trigger" node, kept free of n8n
 * so it can be tested on its own.
 *
 * The trigger subscribes n8n's webhook URL with Zolt's REST hooks
 * (POST /api/v1/webhooks, DELETE /api/v1/webhooks/{id}; Zolt answers 404 to
 * both while webhooks are switched off for the account) and starts the workflow when the
 * outbox sends an approval event. The default is "approval.approved", the
 * event Zolt sends when a person approves.
 *
 * It only listens. Nothing here can approve, publish or change a post.
 */

/** The approval events a workflow can start on. Names match Zolt's outbox exactly. */
export const TRIGGER_EVENTS: Array<{ value: string; name: string; description: string }> = [
  { value: "approval.approved", name: "Post Approved", description: "A person approved a post in Zolt" },
  { value: "approval.changes_requested", name: "Changes Requested", description: "A person asked for changes on a post" },
  { value: "approval.submitted", name: "Sent for Approval", description: "A post was sent to a person to approve" },
  { value: "approval.withdrawn", name: "Taken Back", description: "A post was taken back out of approval" },
];

export const DEFAULT_TRIGGER_EVENTS = ["approval.approved"];

/** Signatures older than this are refused (the same 5 minutes Zolt's docs ask receivers to use). */
export const SIGNATURE_TOLERANCE_S = 300;

/** The events to subscribe: known approval events only, approved when none is picked. */
export function triggerEvents(picked: unknown): string[] {
  const allowed = new Set(TRIGGER_EVENTS.map((e) => e.value));
  const list = (Array.isArray(picked) ? picked : []).map(String).filter((e) => allowed.has(e));
  return list.length ? [...new Set(list)] : [...DEFAULT_TRIGGER_EVENTS];
}

export interface SubscribeRequest {
  method: "POST";
  path: "/api/v1/webhooks";
  body: { url: string; events: string[] };
}

export function subscribeRequest(webhookUrl: string, events: string[]): SubscribeRequest {
  if (!/^https:\/\//i.test(webhookUrl)) {
    throw new Error("Zolt only sends webhooks to https addresses. Use n8n's production webhook URL on https (or a tunnel while testing).");
  }
  return { method: "POST", path: "/api/v1/webhooks", body: { url: webhookUrl, events } };
}

export function unsubscribeRequest(webhookId: string): { method: "DELETE"; path: string } {
  return { method: "DELETE", path: `/api/v1/webhooks/${encodeURIComponent(webhookId)}` };
}

/** The status code on an n8n/axios error, when there is one. */
export function errorStatus(err: unknown): number | undefined {
  const e = err as { httpCode?: string | number; statusCode?: number; response?: { status?: number; statusCode?: number }; cause?: { response?: { status?: number } } };
  const raw = e?.response?.status ?? e?.response?.statusCode ?? e?.statusCode ?? e?.httpCode ?? e?.cause?.response?.status;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

/** A readable message when subscribing fails. Never includes the key. */
export function subscribeErrorMessage(err: unknown): string {
  const status = errorStatus(err);
  if (status === 404) {
    return "Zolt didn't accept a webhook from this key (404): adding webhooks with an API key isn't switched on for this Zolt account yet. Until it is, use n8n's Webhook node with an endpoint added in Zolt → Settings → AI assistants & API → Webhooks.";
  }
  if (status === 403) {
    return "This key can't add webhooks (403). Use a regular key that isn't limited to one board and isn't a test key.";
  }
  const body = (err as { response?: { body?: { error?: { message?: string } | string }; data?: { error?: { message?: string } | string } } })?.response;
  const zolt = body?.body?.error ?? body?.data?.error;
  if (zolt && typeof zolt === "object" && zolt.message) return zolt.message;
  if (typeof zolt === "string") return zolt;
  return (err as Error)?.message || "Zolt didn't accept the webhook.";
}

/**
 * Check `X-Zolt-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`
 * against the secret Zolt returned when the trigger subscribed.
 */
export function verifyZoltSignature(secret: string, rawBody: string, header: string | undefined, nowSeconds: number): boolean {
  if (!secret || !header) return false;
  const parts: Record<string, string> = {};
  for (const piece of header.split(",")) {
    const i = piece.indexOf("=");
    if (i > 0) parts[piece.slice(0, i).trim()] = piece.slice(i + 1).trim();
  }
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(nowSeconds - t) > SIGNATURE_TOLERANCE_S || !/^[0-9a-f]+$/i.test(parts.v1 ?? "")) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex"), "hex");
  const given = Buffer.from(parts.v1, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Zolt's webhook delivery envelope. */
export interface ZoltDelivery {
  id: string;
  event: string;
  created_at: string;
  business_id: string;
  data: Record<string, unknown>;
  test?: boolean;
}

export function asDelivery(body: unknown): ZoltDelivery | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (typeof b.event !== "string" || typeof b.id !== "string") return null;
  return {
    id: b.id,
    event: b.event,
    created_at: String(b.created_at ?? ""),
    business_id: String(b.business_id ?? ""),
    data: b.data && typeof b.data === "object" ? (b.data as Record<string, unknown>) : {},
    ...(b.test === true ? { test: true } : {}),
  };
}

/** The item the workflow receives: the envelope, plus the post's fields lifted up for easy mapping. */
export function deliveryItem(d: ZoltDelivery): Record<string, unknown> {
  return {
    event: d.event,
    event_id: d.id,
    created_at: d.created_at,
    business_id: d.business_id,
    test: d.test === true,
    ...d.data,
  };
}
