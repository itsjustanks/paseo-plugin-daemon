# Connected MCP tools

In **Connectors**, scroll to **Advertised MCP tools**. Search by tool name, or open a connector’s count to
see its advertised names and descriptions. **Refresh tools** asks the host again. When a new check fails, a
recent result for the same configuration may still appear with its earlier timestamp.

The inventory separates user settings, shared project settings, and Claude Code’s project-local settings.
Two entries can have the same name and advertise different tools. A successful HTTP listing confirms that
the connector answered the host probe. A successful listing can contain zero tools. If the connector
requires its provider’s sign-in or runs as a local process, the plugin can show the reason the host could
not obtain a list.

In an existing chat, open **Tools** beside **Machine** to see its Connectors panel. Expand **Advertised
tools** on a configured connector. The panel uses a listing only when the configuration source and
definition match. Configuration switches, account sign-ins, and host tool listings describe different
things. Paseo’s plugin SDK does not expose the running provider’s MCP catalog, so the panel reports current
chat availability as unknown. Older clients keep the existing attention chip and the `/connectors` entry.

Refreshing advertised tools sends MCP initialization and listing requests to configured HTTP connectors. It
does not start local MCP processes, call tools, or send a provider turn.
