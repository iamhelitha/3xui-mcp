import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { panel } from '../panel.js';
import { register } from '../register.js';
import { readAndMerge } from '../merge.js';

const NOTIFIERS = {
    smtp: '/setting/testSmtp',
    telegram: '/setting/testTgBot',
    discord: '/setting/testDiscord',
    wechat: '/setting/testWechat'
};

export function registerPanelTools(server: McpServer): void {
    register(server, {
        name: 'get_settings',
        title: 'Get panel settings',
        description: 'All panel settings. The panel blanks secrets and reports them as has* flags.',
        kind: 'read',
        input: {},
        run: () => panel.post('/setting/all')
    });

    register(server, {
        name: 'update_settings',
        title: 'Change panel settings',
        description: 'Change the given panel settings and keep the rest; names are as get_settings returns them. Blank secrets stay unchanged. A wrong port, path or certificate can lock you out. Port and certificate changes need restart_panel.',
        kind: 'destroy',
        input: {
            changes: z.record(z.unknown()),
            twoFactorCode: z.string().optional().describe('Current code, needed to change two-factor settings')
        },
        run: async ({ changes, twoFactorCode }) => {
            if (Object.keys(changes).length === 0) throw new Error('changes is empty');
            const current = await readAndMerge({ path: '/setting/all', method: 'post' }, {});
            // The panel ignores names it does not know, which would look like success.
            // clear* switches remove a secret and are not part of the current settings.
            const unknown = Object.keys(changes).filter((key) => !(key in current) && !/^clear[A-Z]/.test(key));
            if (unknown.length > 0) throw new Error(`Unknown settings: ${unknown.join(', ')}. Use the names get_settings returns.`);
            const merged = { ...current, ...changes };
            return panel.post('/setting/update', { ...merged, ...(twoFactorCode ? { twoFactorCode } : {}) });
        }
    });

    register(server, {
        name: 'restart_panel',
        title: 'Restart the panel',
        description: 'Restart the 3x-ui process after 3 seconds. The panel is unreachable for a few seconds.',
        kind: 'destroy',
        input: {},
        run: () => panel.post('/setting/restartPanel')
    });

    register(server, {
        name: 'test_notifier',
        title: 'Send a test notification',
        description: 'Send a test message through the saved SMTP, Telegram, Discord or WeChat settings.',
        kind: 'write',
        input: { channel: z.enum(['smtp', 'telegram', 'discord', 'wechat']) },
        run: ({ channel }) => panel.post(NOTIFIERS[channel])
    });

    register(server, {
        name: 'backup_to_telegram',
        title: 'Back up to Telegram',
        description: 'Send a database backup to the Telegram bot admins. Needs the Telegram bot enabled; the panel reports no result.',
        kind: 'write',
        input: {},
        run: () => panel.post('/backuptotgbot')
    });

    register(server, {
        name: 'manage_api_tokens',
        title: 'List, disable or delete API tokens',
        description: 'List the panel API tokens (values are never returned), or enable, disable or delete one by id. Disabling or deleting the token this server uses locks it out.',
        kind: 'destroy',
        input: {
            action: z.enum(['list', 'enable', 'disable', 'delete']),
            id: z.number().int().optional().describe('Required except for list')
        },
        run: async ({ action, id }) => {
            if (action === 'list') return panel.get('/setting/apiTokens');
            if (id === undefined) throw new Error(`id is required for ${action}`);
            const list = (await panel.get('/setting/apiTokens')) as { obj?: Array<{ id: number; scope?: string }> };
            const token = list.obj?.find((entry) => entry.id === id);
            if (!token) throw new Error(`No API token with id ${id}`);
            return action === 'delete'
                ? panel.post(`/setting/apiTokens/delete/${id}`, { expectedScope: token.scope })
                : panel.post(`/setting/apiTokens/setEnabled/${id}`, { enabled: action === 'enable', expectedScope: token.scope });
        }
    });
}
