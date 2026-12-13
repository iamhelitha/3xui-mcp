import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { panel, segment } from '../panel.js';
import { register } from '../register.js';

const email = z.string().min(1).describe('Exact client email');

export function registerDeviceTools(server: McpServer): void {
    register(server, {
        name: 'manage_client_devices',
        title: 'Clear IPs or manage devices',
        description: 'Clear a client\'s recorded IPs, or clear, remove, block or unblock its registered (HWID) devices. See them with get_client_activity.',
        kind: 'destroy',
        input: {
            email,
            action: z.enum(['clear_ips', 'clear_devices', 'remove_device', 'block_device', 'unblock_device']),
            deviceId: z.number().int().optional().describe('Required for remove, block and unblock')
        },
        run: async ({ email: client, action, deviceId }) => {
            const base = `/clients/hwids/${segment(client)}`;
            if (action === 'clear_ips') return panel.post(`/clients/clearIps/${segment(client)}`);
            if (action === 'clear_devices') return panel.send('delete', base);
            if (deviceId === undefined) throw new Error(`deviceId is required for ${action}`);
            if (action === 'remove_device') return panel.send('delete', `${base}/${deviceId}`);
            return panel.post(`${base}/${deviceId}/block`, { blocked: action === 'block_device' });
        }
    });

    register(server, {
        name: 'manage_wireguard_devices',
        title: 'Manage a client\'s WireGuard devices',
        description: 'List, add, update or delete the WireGuard devices of a client, or set how many it may have. The client must be on a WireGuard inbound. The list includes private keys; the device with id "primary" is the client\'s own.',
        kind: 'destroy',
        input: {
            email,
            action: z.enum(['list', 'add', 'update', 'delete', 'set_limit']),
            deviceId: z.string().optional().describe('For update and delete'),
            name: z.string().optional().describe('For add and update'),
            enabled: z.boolean().optional().describe('For update'),
            limit: z.number().int().min(0).optional().describe('For set_limit')
        },
        run: async ({ email: client, action, deviceId, name, enabled, limit }) => {
            const query = `?email=${segment(client)}`;
            if (action === 'list') return panel.get(`/clients/wireguardDevices${query}`);
            if (action === 'add') {
                if (!name) throw new Error('name is required for add');
                return panel.post(`/clients/wireguardDevices${query}`, { name });
            }
            if (action === 'set_limit') {
                if (limit === undefined) throw new Error('limit is required for set_limit');
                return panel.send('put', `/clients/wireguardDevices/limit${query}`, { limit });
            }
            if (!deviceId) throw new Error(`deviceId is required for ${action}`);
            const path = `/clients/wireguardDevices/${segment(deviceId)}${query}`;
            return action === 'delete' ? panel.send('delete', path) : panel.send('patch', path, { name, enable: enabled });
        }
    });

    register(server, {
        name: 'set_client_external_links',
        title: 'Set a client\'s external links',
        description: 'Replace the external share links and subscriptions added to a client\'s subscription. Send the full list; empty removes all.',
        kind: 'destroy',
        input: {
            email,
            externalLinks: z.array(z.record(z.unknown()))
                .describe('e.g. { kind: "link" | "subscription", value, remark, enable, expiryTime }')
        },
        run: ({ email: client, externalLinks }) => panel.post(`/clients/${segment(client)}/externalLinks`, { externalLinks })
    });
}
