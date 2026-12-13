<p align="center">
  <img src="assets/banner.png" alt="3xui-mcp — 3x-ui at your fingertips for AI agents" width="100%" />
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/3xui-mcp"><img alt="npm version" src="https://img.shields.io/npm/v/3xui-mcp.svg"></a>
  <a href="https://www.npmjs.com/package/3xui-mcp"><img alt="npm downloads" src="https://img.shields.io/npm/dw/3xui-mcp.svg"></a>
  <a href="./LICENSE"><img alt="license" src="https://img.shields.io/npm/l/3xui-mcp.svg"></a>
  <img alt="node engine" src="https://img.shields.io/node/v/3xui-mcp.svg">
  <a href="https://github.com/iamhelitha/3xui-mcp/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/iamhelitha/3xui-mcp?style=social"></a>
</p>

# 3xui-mcp

MCP (Model Context Protocol) server for the [3x-ui](https://github.com/MHSanaei/3x-ui) panel, built on [`3xui-api-client`](https://www.npmjs.com/package/3xui-api-client). Manage inbounds and clients on your VPN panel directly from Claude, Cursor, VS Code, or any MCP-compatible client.

Tools are grouped so an agent only loads what it needs. Inbound and client tools are on by default; other groups are turned on with [`THREEXUI_TOOLSETS`](#configuration).

## Contents

- [Requirements](#requirements)
- [Tools](#tools)
- [Configuration](#configuration)
- [Use with an MCP client](#use-with-an-mcp-client)
- [Example prompts](#example-prompts)
- [Agent skill](#agent-skill)
- [Security](#security)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [License](#license)

## Requirements

- Node.js **≥ 18**
- A reachable 3x-ui panel, v3.x or later. The client tools and `get_openapi_spec` use routes that v2.x panels do not have
- Admin credentials for that panel (username/password or an API token)

## Tools

| Tool | Type | Description |
|---|---|---|
| `list_inbounds` | read | List all inbounds |
| `get_inbound` | read | Get one inbound by ID |
| `create_inbound` | write | Create an inbound |
| `update_inbound` | write | Change an inbound's config |
| `delete_inbound` | write | Delete an inbound |
| `bulk_delete_inbounds` | write | Delete several inbounds |
| `set_inbound_enabled` | write | Turn an inbound on or off |
| `reset_inbound_traffic` | write | Zero the traffic counters of one or all inbounds |
| `get_inbound_fallbacks` | read | List an inbound's fallback rules |
| `set_inbound_fallbacks` | write | Replace an inbound's fallback rules |
| `list_clients` | read | List, search, filter and page clients |
| `get_client` | read | Get a client by email, subscription ID or Telegram ID |
| `get_client_traffic` | read | Get a client's traffic usage |
| `list_online_clients` | read | List currently connected clients |
| `create_client` | write | Add a client with auto-generated credentials |
| `update_client` | write | Update a client's limits/expiry/state |
| `delete_client` | write | Delete a client by email |
| `bulk_create_clients` | write | Create several clients |
| `adjust_clients` | write | Renew: add days and GB to clients |
| `set_clients_enabled` | write | Enable or disable clients |
| `bulk_delete_clients` | write | Delete listed, depleted or orphaned clients |
| `reset_client_traffic` | write | Zero client usage counters |
| `set_client_inbounds` | write | Attach or detach clients from inbounds |
| `get_client_links` | read | Share and subscription links |
| `get_client_activity` | read | Last seen, IPs, devices, usage history |
| `list_client_groups` | read | List client groups |
| `set_clients_group` | write | Move clients into or out of a group |
| `manage_client_group` | write | Create, rename, delete or reset a group |

The `api` group is off by default:

| Tool | Type | Description |
|---|---|---|
| `get_openapi_spec` | read | List the panel's API routes, or describe one |
| `call_api` | write | Call any route under `/panel/api` |

The `server` group is off by default:

| Tool | Type | Description |
|---|---|---|
| `get_server_status` | read | Host and Xray status |
| `get_server_history` | read | Time series of a host metric |
| `get_logs` | read | Panel, Xray access and Xray start-up logs |
| `list_xray_versions` | read | Installable Xray versions |
| `manage_xray` | write | Restart, stop or install Xray |
| `generate_credentials` | read | UUIDs, REALITY, ML-DSA, ML-KEM, VLESS encryption and ECH keys |
| `update_geo_files` | write | Download fresh GeoIP and GeoSite files |

The `xray` group is off by default:

| Tool | Type | Description |
|---|---|---|
| `get_xray_config` | read | Running config, template or default |
| `update_xray_template` | write | Replace the config template |
| `get_outbounds_traffic` | read | Traffic per outbound |
| `reset_outbound_traffic` | write | Zero one outbound's counters |
| `test_outbounds` | write | Probe outbounds for delay and status |
| `manage_vpn_outbound` | write | WARP, NordVPN and PIA |

The `nodes`, `hosts` and `panel` groups are off by default:

| Tool | Type | Description |
|---|---|---|
| `list_nodes`, `get_node` | read | Remote nodes and their health |
| `save_node`, `delete_node`, `set_node_enabled` | write | Manage nodes |
| `probe_node` | write | Check a saved node, or connection details before saving |
| `manage_node` | write | Restart Xray or the panel on a node, or update it |
| `list_hosts` | read | Host groups used by subscription links |
| `save_host_group`, `set_host_groups_enabled`, `delete_host_groups`, `reorder_host_groups` | write | Manage host groups |
| `get_settings` | read | Panel settings, secrets blanked |
| `update_settings` | write | Change only the settings you pass |
| `restart_panel` | write | Restart the panel |
| `test_notifier`, `backup_to_telegram` | write | Send a test message or a database backup |
| `manage_api_tokens` | write | List, enable, disable or delete API tokens |

The `routing`, `devices` and `transfer` groups are off by default:

| Tool | Type | Description |
|---|---|---|
| `search_geodata`, `validate_geodata`, `test_route` | read | Geo databases, and where a connection would be routed |
| `get_balancer_status`, `set_balancer_override` | write | Routing balancers in the running core |
| `list_outbound_subscriptions`, `save_outbound_subscription`, `manage_outbound_subscription`, `preview_outbound_subscription` | write | Outbounds loaded from subscription URLs |
| `list_sub_balancers`, `save_sub_balancer`, `delete_sub_balancer` | write | Balancers in client subscriptions |
| `get_reality_watch`, `set_reality_watch`, `switch_reality_target`, `check_reality_targets` | write | REALITY target checks and fallbacks |
| `get_certificate_hash` | read | Certificate SHA-256 for pinning |
| `manage_client_devices`, `manage_wireguard_devices`, `set_client_external_links` | write | A client's IPs, devices and external links |
| `export_clients`, `import_clients`, `import_inbound` | write | Move clients and inbounds |
| `download_database_backup` | write | Save the panel database to a file |
| `get_all_inbound_links` | read | Every share link (contains credentials) |
| `update_panel` | write | Check for or install a 3x-ui update |

`export_clients` and `download_database_backup` write to a new file on the
computer running the server, so credentials do not go through the conversation.
They never overwrite a file.

`list_inbounds` and `list_clients` leave out credentials and keys. `get_inbound` and `get_client` return them.

## Configuration

Set credentials via environment variables — pick **one** auth mode:

```bash
# Required — protocol + host + port, plus your panel's custom base path if it has
# one (most 3x-ui panels do, e.g. a random string appended for security). Example
# shape: https://your-panel.example.com:2053/aB3xR9qKzL
THREEXUI_BASE_URL=https://your-panel.example.com:2053/your-webBasePath

# Cookie auth (admin username/password)
THREEXUI_USERNAME=admin
THREEXUI_PASSWORD=your-password

# OR API token auth (skips username/password)
THREEXUI_API_TOKEN=your-token

# Optional, default "auto"
THREEXUI_PANEL_TYPE=auto   # auto | modern | legacy

# Optional, default "inbounds,clients". Groups: inbounds, clients, server, xray, nodes, hosts, panel, routing, devices, transfer, api, or "all"
THREEXUI_TOOLSETS=inbounds,clients
```

Do **not** include a trailing `/panel` — the underlying client appends panel paths itself.

## Use with an MCP client

No install or path needed — `npx` fetches and runs the published package on demand.

### Claude Desktop

Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "3xui": {
      "command": "npx",
      "args": ["-y", "3xui-mcp"],
      "env": {
        "THREEXUI_BASE_URL": "https://your-panel.example.com:2053/your-webBasePath",
        "THREEXUI_USERNAME": "admin",
        "THREEXUI_PASSWORD": "your-password"
      }
    }
  }
}
```

### Claude Code (CLI)

```bash
claude mcp add --env THREEXUI_BASE_URL=https://your-panel.example.com:2053/your-webBasePath \
  --env THREEXUI_USERNAME=admin \
  --env THREEXUI_PASSWORD=your-password \
  3xui -- npx -y 3xui-mcp
```

### Cursor

Add to `~/.cursor/mcp.json` (global) or `.cursor/mcp.json` (project-scoped) — same schema as Claude Desktop above:

```json
{
  "mcpServers": {
    "3xui": {
      "command": "npx",
      "args": ["-y", "3xui-mcp"],
      "env": {
        "THREEXUI_BASE_URL": "https://your-panel.example.com:2053/your-webBasePath",
        "THREEXUI_USERNAME": "admin",
        "THREEXUI_PASSWORD": "your-password"
      }
    }
  }
}
```

### VS Code (GitHub Copilot)

Add to `.vscode/mcp.json` — note the top-level key is `servers`, not `mcpServers`:

```json
{
  "servers": {
    "3xui": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "3xui-mcp"],
      "env": {
        "THREEXUI_BASE_URL": "https://your-panel.example.com:2053/your-webBasePath",
        "THREEXUI_USERNAME": "admin",
        "THREEXUI_PASSWORD": "your-password"
      }
    }
  }
}
```

### Running from source instead

See [Contributing](#contributing) if you'd rather build and point your MCP config at a local checkout.

## Example prompts

Once configured, you can ask your agent things like:

- "List all my 3x-ui inbounds and how many clients are on each"
- "Show me which clients are currently online"
- "Add a new VLESS client called `alice` to inbound 3 with a 50GB limit"
- "How much data has `bob@example.com` used, and when does it expire?"
- "Extend `alice`'s client by 30 days"
- "Disable the client with email `old-user`"
- "Create a new inbound on port 9000 with the same settings as inbound 1, just a different remark"

The agent maps these to the tool calls above — see [Agent skill](#agent-skill) for the reference it uses to get field formats right.

## Agent skill

[`skills/3xui-mcp/SKILL.md`](skills/3xui-mcp/SKILL.md) documents every tool's required/optional fields, units (GB vs bytes, ms timestamps), and common workflows for an AI agent driving this server — load it alongside the server so the agent doesn't have to guess input shapes from tool descriptions alone.

## Security

- **Your panel credentials grant full admin access.** `THREEXUI_USERNAME`/`THREEXUI_PASSWORD` (or `THREEXUI_API_TOKEN`) are only as safe as the MCP client config file they live in (e.g. `claude_desktop_config.json`) — protect that file with normal OS file permissions, and never commit it. Prefer an API token over username/password where your panel supports it: tokens can be scoped and revoked without invalidating a session. See [`3xui-api-client`'s Session Security notes](https://github.com/iamhelitha/3xui-api-client#session-security) for how the underlying session cookie is handled.
- **`create_client`'s generated credentials are shown once.** The UUID/password/keys returned in that tool's response are not retrievable in plaintext afterward — if you're driving this via an agent, make sure it actually surfaces them to you rather than just reporting success.
- **`call_api` can do anything your credentials can**, including changing panel settings and deleting data. It is only there if you turn on the `api` group.
- **Write tools are irreversible.** `delete_inbound` and `delete_client` have no confirmation step built into the tool itself — that's the calling agent's responsibility (see [`SKILL.md`](skills/3xui-mcp/SKILL.md)'s guidance on this). If you're driving the server directly (not through an agent), double-check IDs/emails before calling them.

## Troubleshooting

**`Missing required environment variable: THREEXUI_BASE_URL`** (or `_USERNAME`/`_PASSWORD`)
Your MCP client's config is missing the `env` block, or it's missing one of the required entries. Check the [Configuration](#configuration) section — exactly one auth mode (username/password or API token) must be fully set.

**Login fails / tools return a 401 or 404**
Confirm `THREEXUI_BASE_URL` doesn't include a trailing `/panel` and does include any custom base path your panel uses. If your panel is on an unusual setup, try setting `THREEXUI_PANEL_TYPE` explicitly (`modern` or `legacy`) instead of `auto`.

**A write tool succeeds but the change isn't visible in the panel UI**
Some panels cache dashboard views — try refreshing. If the tool's response has `success: true`, the change was accepted by the panel API.

**Still stuck?** Open an issue with the tool name, a redacted version of the error, and your panel version if known.

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for development setup, how to add a new tool, and the release process.

## License

[Apache-2.0](LICENSE)
