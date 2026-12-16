import type { IExecuteFunctions, INodeExecutionData, INodeType, INodeTypeDescription, JsonObject } from "n8n-workflow";
import { NodeConnectionTypes, NodeOperationError } from "n8n-workflow";
import { buildRequest, nodeProperties, normalizeBaseUrl } from "../shared/operations";

/**
 * The Zolt node for n8n. Check drafts and pages against the business's
 * own material, save drafts, send them to a person to approve, follow their
 * status and results. There is no approve or publish operation: a person
 * approves in Zolt.
 */

function asJson(value: unknown): JsonObject {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as JsonObject;
  return { data: (value ?? null) as JsonObject["data"] };
}

/** A readable message from an n8n/axios error carrying Zolt's error body. Never includes the key. */
export function zoltErrorMessage(err: unknown): string {
  const e = err as { message?: string; description?: string; response?: { body?: unknown; data?: unknown }; cause?: { response?: { body?: unknown; data?: unknown } } };
  const body = (e?.response?.body ?? e?.response?.data ?? e?.cause?.response?.body ?? e?.cause?.response?.data) as { error?: unknown } | undefined;
  const zolt = body?.error;
  if (zolt && typeof zolt === "object") {
    const { code, message } = zolt as { code?: string; message?: string };
    if (message) return code ? `${message} (${code})` : message;
  }
  if (typeof zolt === "string") return zolt;
  return e?.description || e?.message || "The Zolt request failed.";
}

export class Zolt implements INodeType {
  description: INodeTypeDescription = {
    displayName: "Zolt",
    name: "zolt",
    icon: { light: "file:zolt.svg", dark: "file:zolt.svg" },
    group: ["transform"],
    version: 1,
    subtitle: '={{$parameter["operation"]}}',
    description: "Check posts against your business's own material and send them to a person to approve. Nothing posts without a person's approval.",
    defaults: { name: "Zolt" },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: "zoltApi", required: true }],
    properties: nodeProperties(),
    usableAsTool: true,
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const credentials = await this.getCredentials("zoltApi");
    const base = normalizeBaseUrl(credentials.url);
    const out: INodeExecutionData[] = [];

    for (let i = 0; i < items.length; i++) {
      try {
        const op = String(this.getNodeParameter("operation", i));
        const params: Record<string, unknown> = {};
        for (const name of ["text", "url", "tileId", "postId"]) params[name] = this.getNodeParameter(name, i, "");
        const extra = (this.getNodeParameter("options", i, {}) ?? {}) as Record<string, unknown>;
        const req = buildRequest(op, params, extra);
        const res = await this.helpers.httpRequestWithAuthentication.call(this, "zoltApi", {
          method: req.method,
          url: `${base}${req.path}`,
          ...(req.qs ? { qs: req.qs } : {}),
          ...(req.body ? { body: req.body } : {}),
          json: true,
        });
        out.push({ json: asJson(res), pairedItem: { item: i } });
      } catch (err) {
        const message = zoltErrorMessage(err);
        if (this.continueOnFail()) {
          out.push({ json: { error: message }, pairedItem: { item: i } });
          continue;
        }
        throw new NodeOperationError(this.getNode(), message, { itemIndex: i });
      }
    }
    return [out];
  }
}
