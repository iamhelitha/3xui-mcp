import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { panel } from '../panel.js';
import { register, exactlyOne } from '../register.js';

const inboundId = z.number().int().describe('Numeric inbound ID (see list_inbounds)');

export function registerInboundOpsTools(server: McpServer): void {
    register(server, {
        name: 'set_inbound_enabled',
        title: 'Enable or disable an inbound',
        description: 'Turn an inbound on or off without touching its configuration.',
        kind: 'destroy',
        input: { id: inboundId, enabled: z.boolean() },
        run: ({ id, enabled }) => panel.post(`/inbounds/setEnable/${id}`, { enable: enabled })
    });

    register(server, {
        name: 'reset_inbound_traffic',
        title: 'Reset inbound traffic counters',
        description: 'Zero the upload and download counters of one inbound, or of every inbound with all. Client counters are not touched. Pass exactly one.',
        kind: 'destroy',
        input: { id: inboundId.optional(), all: z.boolean().optional() },
        run: async ({ id, all }) => exactlyOne({ id, all }) === 'all'
            ? panel.post('/inbounds/resetAllTraffics')
            : panel.post(`/inbounds/${id}/resetTraffic`)
    });

    register(server, {
        name: 'bulk_delete_inbounds',
        title: 'Delete several inbounds',
        description: 'Permanently delete several inbounds by ID. Failures are reported per ID. This cannot be undone.',
        kind: 'destroy',
        input: { ids: z.array(z.number().int()).min(1) },
        run: ({ ids }) => panel.post('/inbounds/bulkDel', { ids })
    });

    register(server, {
        name: 'get_inbound_fallbacks',
        title: 'Get inbound fallbacks',
        description: 'List the fallback rules of a VLESS or Trojan TCP-TLS inbound.',
        kind: 'read',
        input: { id: inboundId },
        run: ({ id }) => panel.get(`/inbounds/${id}/fallbacks`)
    });

    register(server, {
        name: 'set_inbound_fallbacks',
        title: 'Replace inbound fallbacks',
        description: 'Replace the whole fallback list of an inbound; an empty list removes all. Non-empty lists need TCP with TLS or REALITY.',
        kind: 'destroy',
        input: {
            id: inboundId,
            fallbacks: z.array(z.record(z.unknown())).describe('Rules, e.g. { childId: 11, path: "/ws", xver: 2 }; also name, alpn, dest')
        },
        run: ({ id, fallbacks }) => panel.post(`/inbounds/${id}/fallbacks`, { fallbacks })
    });
}
