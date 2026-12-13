import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { panel } from '../panel.js';
import { register } from '../register.js';

type JsonObject = Record<string, unknown>;

// The panel answers unknown warp and nord actions with an empty success, so the
// action is checked here.
const VPN_ACTIONS = {
    warp: ['data', 'config', 'reg', 'regMasque', 'changeIp', 'license', 'interval', 'del'],
    nord: ['countries', 'servers', 'reg', 'setKey', 'data', 'del'],
    pia: ['countries', 'servers', 'reg', 'addKey', 'data', 'del']
};

/** The template route packs its answer into a JSON string. */
function unpack(response: unknown): JsonObject {
    const envelope = (response ?? {}) as JsonObject;
    return typeof envelope.obj === 'string' ? { ...envelope, obj: JSON.parse(envelope.obj) } : envelope;
}

export function registerXrayTools(server: McpServer): void {
    register(server, {
        name: 'get_xray_config',
        title: 'Get Xray config',
        description: 'The running config.json, the editable template (obj.xraySetting, with inbound tags and outboundTestUrl), or the factory default template.',
        kind: 'read',
        input: { kind: z.enum(['running', 'template', 'default']) },
        run: async ({ kind }) => {
            if (kind === 'running') return panel.get('/server/getConfigJson');
            if (kind === 'default') return panel.get('/xray/getDefaultJsonConfig');
            const response = await panel.post('/xray/');
            return unpack(response);
        }
    });

    register(server, {
        name: 'update_xray_template',
        title: 'Replace the Xray config template',
        description: 'Replace the whole Xray config template and apply it to the running core. Start from obj.xraySetting of get_xray_config kind template and send all of it back with your changes. A bad template stops Xray.',
        kind: 'destroy',
        input: {
            xraySetting: z.record(z.unknown()).describe('The complete template object'),
            outboundTestUrl: z.string().optional().describe('Omit to keep the current one')
        },
        run: async ({ xraySetting, outboundTestUrl }) => {
            if (!Array.isArray(xraySetting.outbounds) || xraySetting.outbounds.length === 0) {
                throw new Error('xraySetting needs a non-empty outbounds list; send the complete template');
            }
            // The panel resets the test URL when the field is missing.
            const testUrl = outboundTestUrl
                ?? (unpack(await panel.post('/xray/')).obj as JsonObject | undefined)?.outboundTestUrl;
            return panel.postForm('/xray/update', {
                xraySetting: JSON.stringify(xraySetting),
                ...(typeof testUrl === 'string' ? { outboundTestUrl: testUrl } : {})
            });
        }
    });

    register(server, {
        name: 'get_outbounds_traffic',
        title: 'Get outbound traffic',
        description: 'Upload and download totals per outbound tag.',
        kind: 'read',
        input: {},
        run: () => panel.get('/xray/getOutboundsTraffic')
    });

    register(server, {
        name: 'reset_outbound_traffic',
        title: 'Reset outbound traffic',
        description: 'Zero the traffic counters of one outbound.',
        kind: 'destroy',
        input: { tag: z.string().min(1).describe('Outbound tag') },
        run: ({ tag }) => panel.postForm('/xray/resetOutboundsTraffic', { tag })
    });

    register(server, {
        name: 'test_outbounds',
        title: 'Test outbounds',
        description: 'Delay and HTTP status of up to 50 outbounds, probed through a temporary Xray instance. Outbound shapes are in the template from get_xray_config.',
        kind: 'write',
        input: {
            outbounds: z.array(z.record(z.unknown())).min(1).max(50),
            allOutbounds: z.array(z.record(z.unknown())).optional().describe('All outbounds, to resolve dialerProxy chains'),
            mode: z.enum(['tcp', 'real']).optional().describe('tcp dials only; real includes tunnel setup; omit for a warm HTTP round trip')
        },
        run: ({ outbounds, allOutbounds, mode }) => panel.postForm('/xray/testOutbounds', {
            outbounds: JSON.stringify(outbounds),
            ...(allOutbounds ? { allOutbounds: JSON.stringify(allOutbounds) } : {}),
            ...(mode ? { mode } : {})
        })
    });

    register(server, {
        name: 'manage_vpn_outbound',
        title: 'Manage WARP, NordVPN or PIA',
        description: `Run one action of a VPN outbound integration. warp: ${VPN_ACTIONS.warp.join(', ')}. nord: ${VPN_ACTIONS.nord.join(', ')}. pia: ${VPN_ACTIONS.pia.join(', ')}. reg actions create a registration with that provider.`,
        kind: 'destroy',
        input: {
            provider: z.enum(['warp', 'nord', 'pia']),
            action: z.string(),
            fields: z.record(z.string()).optional()
                .describe('Form fields the action needs: privateKey, publicKey, license, interval (hours); countryId, token, key; username, password, countryCode, hostname')
        },
        run: async ({ provider, action, fields }) => {
            if (!VPN_ACTIONS[provider].includes(action)) {
                throw new Error(`${provider} action must be one of: ${VPN_ACTIONS[provider].join(', ')}`);
            }
            return panel.postForm(`/xray/${provider}/${action}`, fields ?? {});
        }
    });
}
