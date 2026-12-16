import type { IAuthenticateGeneric, ICredentialTestRequest, ICredentialType, Icon, INodeProperties } from "n8n-workflow";

/**
 * A Zolt API key (Settings → AI assistants & API in Zolt; shown once). Sent as
 * X-API-Key on every call. n8n stores it encrypted and never shows it again.
 */
export class ZoltApi implements ICredentialType {
  name = "zoltApi";

  displayName = "Zolt API";

  icon: Icon = { light: "file:../icons/zolt.svg", dark: "file:../icons/zolt.svg" };

  documentationUrl = "https://getzolt.ai/developers/api";

  properties: INodeProperties[] = [
    {
      displayName: "API Key",
      name: "apiKey",
      type: "string",
      typeOptions: { password: true },
      default: "",
      required: true,
      description: "Make one in Zolt: Settings → AI assistants & API → + New key. It is shown once.",
    },
    {
      displayName: "Zolt URL",
      name: "url",
      type: "string",
      default: "https://app.getzolt.ai",
      description: "Leave as is unless the Zolt team gave you another address.",
    },
  ];

  authenticate: IAuthenticateGeneric = {
    type: "generic",
    properties: { headers: { "X-API-Key": "={{$credentials.apiKey}}" } },
  };

  // "Test" in n8n's credential dialog: a free, read-only call.
  test: ICredentialTestRequest = {
    request: { baseURL: "={{$credentials.url}}", url: "/api/v1/businesses", method: "GET" },
  };
}
