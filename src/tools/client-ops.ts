import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { panel, segment } from '../panel.js';
import { register, exactlyOne } from '../register.js';

const BYTES_PER_GB = 1024 ** 3;

const emails = z.array(z.string()).min(1).describe('Exact client emails');
const inboundIds = z.array(z.number().int()).min(1).describe('Inbound IDs (see list_inbounds)');

const newClient = z.object({
    email: z.string(),
    inboundIds,
    totalGB: z.number().min(0).optional().describe('Data limit in GB (0 = unlimited)'),
    expiryTime: z.number().int().min(0).optional().describe('Unix ms timestamp (0 = never)'),
    limitIp: z.number().int().min(0).optional(),
    group: z.string().optional(),
    comment: z.string().optional()
});

export function registerClientOpsTools(server: McpServer): void {
    register(server, {
        name: 'bulk_create_clients',
        title: 'Create several clients',
        description: 'Create many clients in one call, each on its own inbounds. The panel generates their credentials; read them with get_client. Skipped emails are reported.',
        kind: 'write',
        input: { clients: z.array(newClient).min(1) },
        run: ({ clients }) => panel.post('/clients/bulkCreate', clients.map(({ inboundIds: ids, totalGB, ...client }) => ({
            client: { ...client, totalGB: Math.round((totalGB ?? 0) * BYTES_PER_GB), enable: true },
            inboundIds: ids
        })))
    });

    register(server, {
        name: 'adjust_clients',
        title: 'Renew or adjust clients',
        description: 'Add or remove days of expiry and GB of quota for several clients, keeping every other setting. Use it for renewals. Clients with no expiry or no quota are left unlimited.',
        kind: 'destroy',
        input: {
            emails,
            addDays: z.number().int().optional().describe('Days to add to expiry; negative shortens'),
            addGB: z.number().optional().describe('GB to add to the quota; negative lowers it'),
            flow: z.string().optional().describe('VLESS flow to set, e.g. xtls-rprx-vision'),
            limitHwid: z.number().int().min(0).optional().describe('Device limit to set (0 = unlimited)')
        },
        run: async ({ emails: list, addDays, addGB, flow, limitHwid }) => {
            if (!addDays && !addGB && flow === undefined && limitHwid === undefined) {
                throw new Error('Pass at least one of addDays, addGB, flow or limitHwid');
            }
            return panel.post('/clients/bulkAdjust', {
                emails: list,
                addDays: addDays ?? 0,
                addBytes: Math.round((addGB ?? 0) * BYTES_PER_GB),
                flow,
                limitHwid
            });
        }
    });

    register(server, {
        name: 'set_clients_enabled',
        title: 'Enable or disable clients',
        description: 'Enable or disable several clients on every inbound they are attached to.',
        kind: 'destroy',
        input: { emails, enabled: z.boolean() },
        run: ({ emails: list, enabled }) => panel.post(`/clients/${enabled ? 'bulkEnable' : 'bulkDisable'}`, { emails: list })
    });

    register(server, {
        name: 'bulk_delete_clients',
        title: 'Delete several clients',
        description: 'Permanently delete clients: the listed emails, every depleted client (out of traffic or expired), or every orphan (on no inbound). Pass exactly one. This cannot be undone.',
        kind: 'destroy',
        input: {
            emails: emails.optional(),
            depleted: z.boolean().optional(),
            orphans: z.boolean().optional(),
            keepTraffic: z.boolean().optional().describe('With emails: keep their traffic records')
        },
        run: async ({ emails: list, depleted, orphans, keepTraffic }) => {
            const mode = exactlyOne({ emails: list, depleted, orphans });
            if (mode === 'depleted') return panel.post('/clients/delDepleted');
            if (mode === 'orphans') return panel.post('/clients/delOrphans');
            return panel.post('/clients/bulkDel', { emails: list, keepTraffic: keepTraffic ?? false });
        }
    });

    register(server, {
        name: 'reset_client_traffic',
        title: 'Reset client traffic counters',
        description: 'Zero the usage counters of the listed clients, or of every client with all. Quotas and expiry are unchanged. Pass exactly one.',
        kind: 'destroy',
        input: { emails: emails.optional(), all: z.boolean().optional() },
        run: async ({ emails: list, all }) => exactlyOne({ emails: list, all }) === 'all'
            ? panel.post('/clients/resetAllTraffics')
            : panel.post('/clients/bulkResetTraffic', { emails: list })
    });

    register(server, {
        name: 'set_client_inbounds',
        title: 'Attach or detach clients',
        description: 'Attach existing clients to more inbounds, or detach them, keeping their records and credentials.',
        kind: 'destroy',
        input: { emails, inboundIds, action: z.enum(['attach', 'detach']) },
        run: async ({ emails: list, inboundIds: ids, action }) => list.length === 1
            ? panel.post(`/clients/${segment(list[0])}/${action}`, { inboundIds: ids })
            : panel.post(`/clients/${action === 'attach' ? 'bulkAttach' : 'bulkDetach'}`, { emails: list, inboundIds: ids })
    });

    register(server, {
        name: 'get_client_links',
        title: 'Get share or subscription links',
        description: 'Get the share links (vless://, trojan://, ...) of a client by email, or of every client on a subscription ID. Pass exactly one. The links contain credentials.',
        kind: 'read',
        input: { email: z.string().optional(), subId: z.string().optional() },
        run: async ({ email, subId }) => exactlyOne({ email, subId }) === 'email'
            ? panel.get(`/clients/links/${segment(email!)}`)
            : panel.get(`/clients/subLinks/${segment(subId!)}`)
    });

    register(server, {
        name: 'get_client_activity',
        title: 'Get client activity',
        description: 'Connection history: last seen time of every client (last_online), or for one client its source IPs (ips), registered devices (hwids) or usage history (usage). For who is online now use list_online_clients.',
        kind: 'read',
        input: {
            kind: z.enum(['last_online', 'ips', 'hwids', 'usage']),
            email: z.string().optional().describe('Required for ips, hwids and usage')
        },
        run: async ({ kind, email }) => {
            if (kind === 'last_online') return panel.post('/clients/lastOnline');
            if (!email) throw new Error(`email is required for kind ${kind}`);
            if (kind === 'usage') return panel.get(`/clients/usageHistory/${segment(email)}`);
            return panel.post(`/clients/${kind}/${segment(email)}`);
        }
    });

    register(server, {
        name: 'list_client_groups',
        title: 'List client groups',
        description: 'List client groups with their member counts. Filter list_clients by group to see members.',
        kind: 'read',
        input: {},
        run: () => panel.get('/clients/groups')
    });

    register(server, {
        name: 'set_clients_group',
        title: 'Move clients into or out of a group',
        description: 'Put clients in a group, creating it if needed, or take them out of their group when group is empty.',
        kind: 'destroy',
        input: { emails, group: z.string().describe('Group name; empty removes the clients from their group') },
        run: async ({ emails: list, group }) => group.trim()
            ? panel.post('/clients/groups/bulkAdd', { emails: list, group: group.trim() })
            : panel.post('/clients/groups/bulkRemove', { emails: list })
    });

    register(server, {
        name: 'manage_client_group',
        title: 'Create, rename, delete or reset a group',
        description: 'Create, rename or delete a client group, or reset its traffic counter. Deleting a group keeps its clients.',
        kind: 'destroy',
        input: {
            action: z.enum(['create', 'rename', 'delete', 'reset_traffic']),
            name: z.string().min(1),
            newName: z.string().min(1).optional().describe('Required for rename')
        },
        run: async ({ action, name, newName }) => {
            if (action === 'rename') {
                if (!newName) throw new Error('newName is required for rename');
                return panel.post('/clients/groups/rename', { oldName: name, newName });
            }
            const route = { create: 'create', delete: 'delete', reset_traffic: 'resetTraffic' }[action];
            return panel.post(`/clients/groups/${route}`, { name });
        }
    });
}
