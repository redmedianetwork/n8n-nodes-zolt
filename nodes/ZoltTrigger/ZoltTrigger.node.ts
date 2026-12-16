import type { IDataObject, IHookFunctions, INodeType, INodeTypeDescription, IWebhookFunctions, IWebhookResponseData } from "n8n-workflow";
import { NodeConnectionTypes, NodeOperationError } from "n8n-workflow";
import { normalizeBaseUrl } from "../shared/operations";
import {
  DEFAULT_TRIGGER_EVENTS,
  TRIGGER_EVENTS,
  asDelivery,
  deliveryItem,
  errorStatus,
  subscribeErrorMessage,
  subscribeRequest,
  triggerEvents,
  unsubscribeRequest,
  verifyZoltSignature,
} from "../shared/trigger";

/**
 * "Zolt Trigger" — starts a workflow when a person approves a
 * post in Zolt (or, if picked, on the other approval events).
 *
 * Activating the workflow subscribes n8n's webhook URL with
 * POST /api/v1/webhooks and keeps the returned id and signing secret in the
 * node's static data; deactivating removes it with DELETE /api/v1/webhooks/{id}.
 * Every delivery's X-Zolt-Signature is checked with that secret; anything
 * unsigned, stale or for another event is answered and dropped.
 *
 * It only listens: no trigger or operation in this package can approve.
 */

interface TriggerStaticData {
  webhookId?: string;
  webhookSecret?: string;
  [key: string]: unknown;
}

function staticData(ctx: IHookFunctions | IWebhookFunctions): TriggerStaticData {
  return ctx.getWorkflowStaticData("node") as TriggerStaticData;
}

export class ZoltTrigger implements INodeType {
  description: INodeTypeDescription = {
    displayName: "Zolt Trigger",
    name: "zoltTrigger",
    icon: { light: "file:zolt.svg", dark: "file:zolt.svg" },
    group: ["trigger"],
    version: 1,
    subtitle: '={{$parameter["events"].join(", ")}}',
    description: "Starts the workflow when a person approves a post in Zolt.",
    defaults: { name: "Zolt Trigger" },
    inputs: [],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: "zoltApi", required: true }],
    webhooks: [{ name: "default", httpMethod: "POST", responseMode: "onReceived", path: "webhook" }],
    properties: [
      {
        displayName: "Events",
        name: "events",
        type: "multiOptions",
        default: ["approval.approved"],
        required: true,
        description: "Which approval events start the workflow. A person always does the approving, in Zolt.",
        options: TRIGGER_EVENTS.map((e) => ({ name: e.name, value: e.value, description: e.description })),
      },
      {
        displayName: "Include Test Events",
        name: "includeTest",
        type: "boolean",
        default: false,
        description: "Whether to also start on events from Zolt's Agent test board (marked test). Off: they are ignored.",
      },
    ],
  };

  webhookMethods = {
    default: {
      /** Zolt has no "list my webhooks" call, so a stored id is the record that one exists. */
      async checkExists(this: IHookFunctions): Promise<boolean> {
        return Boolean(staticData(this).webhookId);
      },

      async create(this: IHookFunctions): Promise<boolean> {
        const webhookUrl = this.getNodeWebhookUrl("default");
        if (!webhookUrl) throw new NodeOperationError(this.getNode(), "n8n didn't give this trigger a webhook URL.");
        const credentials = await this.getCredentials("zoltApi");
        const base = normalizeBaseUrl(credentials.url);
        const req = subscribeRequest(webhookUrl, triggerEvents(this.getNodeParameter("events", DEFAULT_TRIGGER_EVENTS)));
        let res: { id?: unknown; secret?: unknown };
        try {
          res = (await this.helpers.httpRequestWithAuthentication.call(this, "zoltApi", {
            method: req.method,
            url: `${base}${req.path}`,
            body: req.body,
            json: true,
          })) as { id?: unknown; secret?: unknown };
        } catch (err) {
          throw new NodeOperationError(this.getNode(), subscribeErrorMessage(err));
        }
        if (typeof res?.id !== "string" || typeof res?.secret !== "string") {
          throw new NodeOperationError(this.getNode(), "Zolt's answer had no webhook id or signing secret.");
        }
        const data = staticData(this);
        data.webhookId = res.id;
        data.webhookSecret = res.secret;
        return true;
      },

      async delete(this: IHookFunctions): Promise<boolean> {
        const data = staticData(this);
        if (!data.webhookId) return true;
        const credentials = await this.getCredentials("zoltApi");
        const base = normalizeBaseUrl(credentials.url);
        const req = unsubscribeRequest(data.webhookId);
        try {
          await this.helpers.httpRequestWithAuthentication.call(this, "zoltApi", { method: req.method, url: `${base}${req.path}`, json: true });
        } catch (err) {
          // Already gone (removed in Zolt's Settings, or the switch is off): nothing left to remove.
          if (errorStatus(err) !== 404) return false;
        }
        delete data.webhookId;
        delete data.webhookSecret;
        return true;
      },
    },
  };

  async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
    const req = this.getRequestObject();
    const headers = this.getHeaderData();
    const header = headers["x-zolt-signature"];
    const raw = req.rawBody !== undefined ? req.rawBody.toString() : JSON.stringify(req.body ?? {});
    const secret = staticData(this).webhookSecret ?? "";
    if (!verifyZoltSignature(secret, raw, Array.isArray(header) ? header[0] : header, Math.floor(Date.now() / 1000))) {
      this.getResponseObject().status(401).json({ error: "Signature didn't match." });
      return { noWebhookResponse: true };
    }
    const delivery = asDelivery(req.body ?? safeParse(raw));
    const events = triggerEvents(this.getNodeParameter("events", DEFAULT_TRIGGER_EVENTS));
    const includeTest = this.getNodeParameter("includeTest", false) === true;
    // Answer 200 either way, so Zolt doesn't retry an event this workflow doesn't want.
    if (!delivery || !events.includes(delivery.event) || (delivery.test && !includeTest)) return {};
    return { workflowData: [[{ json: deliveryItem(delivery) as IDataObject }]] };
  }
}

function safeParse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
