import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { panel, segment } from '../panel.js';
import { register, exactlyOne } from '../register.js';

type JsonObject = Record<string, unknown>;

const subscriptionFields = {
    remark: z.string().optional(),
    url: z.string().optional().describe('Subscription URL (required when adding)'),
    tagPrefix: z.string().optional(),
    userAgent: z.string().optional(),
    updateInterval: z.number().int().min(1).optional().describe('Seconds between refreshes'),
    enabled: z.boolean().optional(),
    allowPrivate: z.boolean().optional().describe('Allow private network addresses'),
    allowInsecure: z.boolean().optional().describe('Skip TLS verification'),
    prepend: z.boolean().optional().describe('Put these outbounds before the template ones')
};

/** The update routes replace the whole row, so start from the stored one. */
async function stored(listPath: string, id: number): Promise<JsonObject> {
    const response = (await panel.get(listPath)) as { success?: boolean; msg?: string; obj?: JsonObject[] };
    const row = response.obj?.find((entry) => entry.id === id);
    if (!row) throw new Error(`Nothing with id ${id}${response.msg ? `: ${response.msg}` : ''}`);
    return row;
}

const defined = (object: JsonObject) => Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined));
const asText = (object: JsonObject) => Object.fromEntries(Object.entries(defined(object)).map(([key, value]) => [key, String(value)]));

export function registerRoutingTools(server: McpServer): void {
    register(server, {
        name: 'search_geodata',
        title: 'Browse geo databases',
        description: 'List the geo .dat files on the panel host (files), the categories in one (categories, needs file) or the rules in a category (entries, needs file and code).',
        kind: 'read',
        input: {
            what: z.enum(['files', 'categories', 'entries']),
            file: z.string().optional().describe('e.g. geosite.dat'),
            code: z.string().optional().describe('Category, e.g. google'),
            q: z.string().optional().describe('Search text'),
            offset: z.number().int().min(0).optional(),
            limit: z.number().int().min(1).max(500).optional()
        },
        run: async ({ what, ...query }) => {
            if (what !== 'files' && !query.file) throw new Error(`file is required for ${what}`);
            if (what === 'entries' && !query.code) throw new Error('code is required for entries');
            const search = new URLSearchParams(asText(query)).toString();
            return panel.get(`/xray/geodata/${what}${search ? `?${search}` : ''}`);
        }
    });

    register(server, {
        name: 'validate_geodata',
        title: 'Check routing tokens',
        description: 'Return the routing tokens (such as geosite:google or geoip:cn) that do not resolve against the databases on disk.',
        kind: 'read',
        input: { tokens: z.array(z.string()).min(1), kind: z.enum(['domain', 'ip']) },
        run: ({ tokens, kind }) => panel.postForm('/xray/geodata/validate', { tokens: tokens.join(','), kind })
    });

    register(server, {
        name: 'test_route',
        title: 'Ask where a connection would be routed',
        description: 'Which outbound the running Xray router would pick for a connection. No traffic is sent. Give a domain or an IP.',
        kind: 'read',
        input: {
            domain: z.string().optional(),
            ip: z.string().optional(),
            port: z.number().int().min(0).max(65535).optional(),
            network: z.enum(['tcp', 'udp']).optional(),
            protocol: z.string().optional().describe('Sniffed protocol, e.g. tls or http'),
            inboundTag: z.string().optional(),
            email: z.string().optional()
        },
        run: async (args) => {
            if (!args.domain && !args.ip) throw new Error('domain or ip is required');
            return panel.postForm('/xray/routeTest', asText(args));
        }
    });

    register(server, {
        name: 'get_balancer_status',
        title: 'Get routing balancer status',
        description: 'Current override and preferred targets of routing balancers in the running core.',
        kind: 'read',
        input: { tags: z.array(z.string()).min(1).describe('Balancer tags from the Xray template') },
        run: ({ tags }) => panel.postForm('/xray/balancerStatus', { tags: tags.join(',') })
    });

    register(server, {
        name: 'set_balancer_override',
        title: 'Force a routing balancer target',
        description: 'Make a balancer always pick one outbound; an empty target removes the override.',
        kind: 'destroy',
        input: { tag: z.string().min(1), target: z.string().describe('Outbound tag, or empty to clear') },
        run: ({ tag, target }) => panel.postForm('/xray/balancerOverride', { tag, target })
    });

    register(server, {
        name: 'list_outbound_subscriptions',
        title: 'List outbound subscriptions',
        description: 'Remote URLs that supply extra outbounds.',
        kind: 'read',
        input: {},
        run: () => panel.get('/xray/outbound-subs'),
        shape: (response) => {
            const envelope = response as { obj?: JsonObject[] };
            // The cached outbound list can be very large.
            return { ...envelope, obj: envelope.obj?.map(({ lastFetchedOutbounds: _cached, ...row }) => row) ?? [] };
        }
    });

    register(server, {
        name: 'save_outbound_subscription',
        title: 'Add or update an outbound subscription',
        description: 'Add a subscription, or with id change the given fields of one. The panel fetches the URL.',
        kind: 'destroy',
        input: { id: z.number().int().optional(), ...subscriptionFields },
        run: async ({ id, ...changes }) => {
            const current = id === undefined ? {} : await stored('/xray/outbound-subs', id);
            const merged: JsonObject = { ...current, ...defined(changes) };
            if (!merged.url) throw new Error('url is required');
            const fields = Object.keys(subscriptionFields)
                .filter((key) => merged[key] !== undefined)
                .map((key): [string, string] => [key, String(merged[key])]);
            return panel.postForm(id === undefined ? '/xray/outbound-subs' : `/xray/outbound-subs/${id}`, fields);
        }
    });

    register(server, {
        name: 'manage_outbound_subscription',
        title: 'Refresh, move or delete an outbound subscription',
        description: 'Fetch a subscription again, move it up or down in priority, or delete it.',
        kind: 'destroy',
        input: { id: z.number().int(), action: z.enum(['refresh', 'move_up', 'move_down', 'delete']) },
        run: ({ id, action }) => {
            if (action === 'refresh') return panel.post(`/xray/outbound-subs/${id}/refresh`);
            if (action === 'delete') return panel.post(`/xray/outbound-subs/${id}/del`);
            return panel.postForm(`/xray/outbound-subs/${id}/move`, { dir: action === 'move_up' ? 'up' : 'down' });
        }
    });

    register(server, {
        name: 'preview_outbound_subscription',
        title: 'Preview a subscription URL',
        description: 'Fetch and parse a subscription URL into outbounds without saving anything.',
        kind: 'write',
        input: { url: z.string(), userAgent: z.string().optional() },
        run: ({ url, userAgent }) => panel.postForm('/xray/outbound-subs/parse', asText({ url, userAgent }))
    });

    register(server, {
        name: 'list_sub_balancers',
        title: 'List subscription balancers',
        description: 'Client-side balancers added to JSON subscriptions, with any problems.',
        kind: 'read',
        input: {},
        run: () => panel.get('/sub-balancers')
    });

    register(server, {
        name: 'save_sub_balancer',
        title: 'Add or update a subscription balancer',
        description: 'Add a subscription balancer, or with id change the given fields of one.',
        kind: 'destroy',
        input: {
            id: z.number().int().optional(),
            remark: z.string().optional().describe('Required when adding'),
            strategy: z.enum(['leastLoad', 'leastPing', 'random', 'roundRobin']).optional(),
            inboundIds: z.array(z.number().int()).optional(),
            memberWeights: z.record(z.number()).optional().describe('Inbound ID to weight, for leastLoad'),
            sortOrder: z.number().int().min(1).optional(),
            enabled: z.boolean().optional()
        },
        run: async ({ id, ...changes }) => {
            const current = id === undefined ? {} : await stored('/sub-balancers', id);
            const merged: JsonObject = { ...current, ...defined(changes) };
            if (!merged.remark) throw new Error('remark is required');
            const fields: Array<[string, string]> = [];
            for (const key of ['remark', 'strategy', 'sortOrder', 'enabled']) {
                if (merged[key] !== undefined && merged[key] !== '') fields.push([key, String(merged[key])]);
            }
            for (const inboundId of (merged.inboundIds ?? []) as number[]) {
                fields.push(['inboundIds', String(inboundId)]);
            }
            if (merged.memberWeights) fields.push(['memberWeights', JSON.stringify(merged.memberWeights)]);
            return panel.postForm(id === undefined ? '/sub-balancers' : `/sub-balancers/${id}`, fields);
        }
    });

    register(server, {
        name: 'delete_sub_balancer',
        title: 'Delete a subscription balancer',
        description: 'Delete a subscription balancer.',
        kind: 'destroy',
        input: { id: z.number().int() },
        run: ({ id }) => panel.post(`/sub-balancers/${id}/del`)
    });

    register(server, {
        name: 'get_reality_watch',
        title: 'Get REALITY target watch',
        description: 'Current target, spares, last check and switch history of watched REALITY inbounds; all, or one by inbound ID.',
        kind: 'read',
        input: { inboundId: z.number().int().optional() },
        run: ({ inboundId }) => panel.get(inboundId === undefined ? '/realityWatch/list' : `/realityWatch/status/${segment(inboundId)}`)
    });

    register(server, {
        name: 'set_reality_watch',
        title: 'Set REALITY spare targets',
        description: 'Set an inbound\'s spare REALITY targets (host[:port], best first, at most 10) and whether a dead target is replaced automatically.',
        kind: 'destroy',
        input: { inboundId: z.number().int(), auto: z.boolean(), spares: z.array(z.string()).max(10) },
        run: ({ inboundId, auto, spares }) => panel.post(`/realityWatch/save/${inboundId}`, { auto, spares })
    });

    register(server, {
        name: 'switch_reality_target',
        title: 'Switch a REALITY target',
        description: 'Move a REALITY inbound to a new target now. The panel refuses a target that fails its checks.',
        kind: 'destroy',
        input: { inboundId: z.number().int(), target: z.string() },
        run: ({ inboundId, target }) => panel.post(`/realityWatch/switch/${inboundId}`, { target })
    });

    register(server, {
        name: 'check_reality_targets',
        title: 'Check REALITY targets',
        description: 'Probe candidates from the panel host. With target, run the server check and a real REALITY connection; with scan (comma-separated domains, IPs or ranges), rank them by feasibility and latency. Pass one.',
        kind: 'write',
        input: { target: z.string().optional(), scan: z.string().optional() },
        run: async ({ target, scan }) => exactlyOne({ target, scan }) === 'target'
            ? panel.post('/realityWatch/test', { target })
            : panel.postForm('/server/scanRealityTargets', { targets: scan! })
    });

    register(server, {
        name: 'get_certificate_hash',
        title: 'Get a certificate SHA-256',
        description: 'SHA-256 of a certificate for pinning: from a live server (host[:port]) or a certificate file on the panel host. Pass one.',
        kind: 'read',
        input: { server: z.string().optional(), certFile: z.string().optional() },
        run: async ({ server: host, certFile }) => exactlyOne({ server: host, certFile }) === 'server'
            ? panel.postForm('/server/getRemoteCertHash', { server: host! })
            : panel.postForm('/server/getCertHash', { certFile: certFile! })
    });
}
