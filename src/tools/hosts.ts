import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { panel, segment } from '../panel.js';
import { register } from '../register.js';
import { readAndMerge } from '../merge.js';

const groupId = z.string().min(1).describe('Host group ID (see list_hosts)');
const groupIds = z.array(z.string().min(1)).min(1).describe('Host group IDs (see list_hosts)');

export function registerHostTools(server: McpServer): void {
    register(server, {
        name: 'list_hosts',
        title: 'List host groups',
        description: 'Host groups: the addresses and TLS overrides that subscription links use for inbounds. Optionally for one inbound.',
        kind: 'read',
        input: { inboundId: z.number().int().optional() },
        run: ({ inboundId }) => panel.get(inboundId === undefined ? '/hosts/list' : `/hosts/byInbound/${inboundId}`)
    });

    register(server, {
        name: 'save_host_group',
        title: 'Add or update a host group',
        description: 'Add a host group, or with groupId change the given fields of one. Fields: inboundIds and remark (required when adding), hosts (addresses), port, security, sni, tags and others as list_hosts shows them.',
        kind: 'destroy',
        input: { groupId: groupId.optional(), host: z.record(z.unknown()) },
        run: async ({ groupId: id, host }) => id === undefined
            ? panel.post('/hosts/add', host)
            : panel.post(`/hosts/update/${segment(id)}`, await readAndMerge({ path: `/hosts/get/${segment(id)}` }, host))
    });

    register(server, {
        name: 'set_host_groups_enabled',
        title: 'Enable or disable host groups',
        description: 'Turn host groups on or off.',
        kind: 'destroy',
        input: { groupIds, enabled: z.boolean() },
        run: ({ groupIds: ids, enabled }) => panel.post('/hosts/bulk/setEnable', { ids, enable: enabled })
    });

    register(server, {
        name: 'delete_host_groups',
        title: 'Delete host groups',
        description: 'Permanently delete host groups.',
        kind: 'destroy',
        input: { groupIds },
        run: ({ groupIds: ids }) => panel.post('/hosts/bulk/del', { ids })
    });

    register(server, {
        name: 'reorder_host_groups',
        title: 'Reorder host groups',
        description: 'Set the order of host groups; groups left out follow in their previous order.',
        kind: 'destroy',
        input: { groupIds },
        run: ({ groupIds: ids }) => panel.post('/hosts/reorder', { ids })
    });
}
