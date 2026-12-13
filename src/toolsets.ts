import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerInboundTools } from './tools/inbounds.js';
import { registerClientTools } from './tools/clients.js';
import { registerApiTools } from './tools/api.js';
import { registerInboundOpsTools } from './tools/inbound-ops.js';
import { registerClientOpsTools } from './tools/client-ops.js';
import { registerServerTools } from './tools/server.js';
import { registerXrayTools } from './tools/xray.js';
import { registerNodeTools } from './tools/nodes.js';
import { registerHostTools } from './tools/hosts.js';
import { registerPanelTools } from './tools/panel-admin.js';
import { registerRoutingTools } from './tools/routing.js';
import { registerDeviceTools } from './tools/devices.js';
import { registerTransferTools } from './tools/transfer.js';

const toolsets = {
    inbounds: [registerInboundTools, registerInboundOpsTools],
    clients: [registerClientTools, registerClientOpsTools],
    server: [registerServerTools],
    xray: [registerXrayTools],
    nodes: [registerNodeTools],
    hosts: [registerHostTools],
    panel: [registerPanelTools],
    routing: [registerRoutingTools],
    devices: [registerDeviceTools],
    transfer: [registerTransferTools],
    api: [registerApiTools]
} satisfies Record<string, Array<(server: McpServer) => void>>;

type Toolset = keyof typeof toolsets;

const ALL = Object.keys(toolsets) as Toolset[];
const DEFAULT: Toolset[] = ['inbounds', 'clients'];

/** Reads a THREEXUI_TOOLSETS value: a comma-separated list, or "all". */
export function parseToolsets(raw: string | undefined): Toolset[] {
    const names = (raw ?? '').split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
    if (names.length === 0) {
        return DEFAULT;
    }
    if (names.includes('all')) {
        return ALL;
    }
    const unknown = names.filter((name) => !(ALL as string[]).includes(name));
    if (unknown.length > 0) {
        throw new Error(`Unknown THREEXUI_TOOLSETS value "${unknown.join(', ')}". Use any of: ${ALL.join(', ')}, or all.`);
    }
    return [...new Set(names)] as Toolset[];
}

export function registerToolsets(server: McpServer, names: Toolset[]): void {
    for (const name of names) {
        for (const registerTools of toolsets[name]) {
            registerTools(server);
        }
    }
}
