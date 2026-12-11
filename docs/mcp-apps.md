# MCP Apps in Paseo

In **Plugins → Connectors → Advertised MCP tools**, expand an HTTP connector and choose **Open app**
beside a tool. The chat’s **Tools** control also offers this action for an enabled, unshadowed connector
with a matching source. On clients with Paseo’s HtmlFrame, the app opens in place. To populate a
result-driven app, choose **Run [tool]…**, enter its JSON arguments and select **Run and show result**.
This executes a new call using the selected connection. Opening the view alone reads the UI resource.

An app can request additional tools that its server associates with the same resource and exposes to
apps. Each request shows the connector, tool name and exact arguments outside the frame. **Run tool
once** sends the request. **Decline** returns a refusal to the app. Closing the view ends the
connection. Sessions expire after ten minutes.

In a conversation, a completed, qualified MCP call with a single embedded HTML app resource can show
**Open app** beside its tool details. The view receives that call’s input and result. Historical views
support local interactions only. Paseo’s public plugin SDK does not expose the provider-owned MCP
session for subsequent calls. When only the tool definition links to the UI, open the app from
Connectors. That independent session never automatically replays a historical call.

The bridge supports the MCP Apps 2026-01-26 handshake, input/result notifications and confirmed,
same-resource tool calls from Connectors. Apps must supply self-contained HTML with the MCP Apps MIME
type. The frame uses Paseo’s default network isolation. External asset or API origins, legacy
window.openai widgets, stdio process launches, OAuth handoffs and access to unrelated resources are
outside this implementation. Oversized embedded results and clients without HtmlFrame retain the native
tool display.
