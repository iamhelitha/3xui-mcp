import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { panel } from '../panel.js';
import { register } from '../register.js';
import { readAndMerge } from '../merge.js';

const nodeId = z.number().int().describe('Node ID (see list_nodes)');
const connection = 'name, address, port and apiToken (all required; apiToken is write-only), scheme, basePath, enable, tlsVerifyMode, inboundSyncMode, allowPrivateAddress, remark';

export function registerNodeTools(server: McpServer): void {
    register(server, {
        name: 'list_nodes',
        title: 'List nodes',
        description: 'List the remote nodes this panel manages, with status and health.',
        kind: 'read',
        input: {},
        run: () => panel.get('/nodes/list')
    });

    register(server, {
        name: 'get_node',
        title: 'Get a node',
        description: 'Full settings of one node. Its API token is never returned.',
        kind: 'read',
        input: { id: nodeId },
        run: ({ id }) => panel.get(`/nodes/get/${id}`)
    });

    register(server, {
        name: 'save_node',
        title: 'Add or update a node',
        description: `Add a node, or with id change the given fields of one. Fields: ${connection}. Omit apiToken on update to keep the stored one.`,
        kind: 'destroy',
        input: { id: nodeId.optional(), node: z.record(z.unknown()) },
        run: async ({ id, node }) => id === undefined
            ? panel.post('/nodes/add', node)
            : panel.post(`/nodes/update/${id}`, await readAndMerge({ path: `/nodes/get/${id}` }, node))
    });

    register(server, {
        name: 'delete_node',
        title: 'Delete a node',
        description: 'Remove a node from this panel. Inbounds bound to it are not moved.',
        kind: 'destroy',
        input: { id: nodeId },
        run: ({ id }) => panel.post(`/nodes/del/${id}`)
    });

    register(server, {
        name: 'set_node_enabled',
        title: 'Enable or disable a node',
        description: 'Pause or resume traffic sync with a node.',
        kind: 'destroy',
        input: { id: nodeId, enabled: z.boolean() },
        run: ({ id, enabled }) => panel.post(`/nodes/setEnable/${id}`, { enable: enabled })
    });

    register(server, {
        name: 'probe_node',
        title: 'Check a node',
        description: `Check reachability and health of a saved node (id), or try connection details without saving them (node: ${connection}). Pass one.`,
        kind: 'write',
        input: { id: nodeId.optional(), node: z.record(z.unknown()).optional() },
        run: async ({ id, node }) => {
            if ((id === undefined) === (node === undefined)) throw new Error('Pass exactly one of: id, node');
            return id === undefined ? panel.post('/nodes/test', node) : panel.post(`/nodes/probe/${id}`);
        }
    });

    register(server, {
        name: 'manage_node',
        title: 'Restart or update a node',
        description: 'Restart Xray or the panel on a node, or update its panel to the latest release. Connections drop.',
        kind: 'destroy',
        input: { id: nodeId, action: z.enum(['restart_xray', 'restart_panel', 'update_panel']) },
        run: ({ id, action }) => {
            if (action === 'update_panel') return panel.post('/nodes/updatePanel', { ids: [id], dev: false });
            return panel.post(`/nodes/${action === 'restart_xray' ? 'restartXray' : 'restartPanel'}/${id}`);
        }
    });
}
