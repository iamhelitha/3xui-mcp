import { z } from 'zod';
import { readFile, writeFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { panel } from '../panel.js';
import { register } from '../register.js';

// Exports and backups hold every credential, so they go to a file rather than
// into the agent's context.

const filePath = z.string().describe('Absolute path on the computer running this server');

function checkPath(path: string): string {
    if (!isAbsolute(path)) throw new Error('filePath must be an absolute path');
    return path;
}

/** Fails rather than overwriting, and keeps the file private where the OS supports it. */
function save(path: string, data: string | Buffer): Promise<void> {
    return writeFile(checkPath(path), data, { flag: 'wx', mode: 0o600 });
}

export function registerTransferTools(server: McpServer): void {
    register(server, {
        name: 'export_clients',
        title: 'Export clients to a file',
        description: 'Write every client, with credentials, inbounds and traffic, to a new JSON file that import_clients can read.',
        kind: 'write',
        input: { filePath },
        run: async ({ filePath: path }) => {
            checkPath(path);
            const response = (await panel.get('/clients/export')) as { success?: boolean; msg?: string; obj?: unknown[] };
            if (response.success === false) return response;
            const items = response.obj ?? [];
            await save(path, JSON.stringify(items, null, 2));
            return { success: true, msg: `Wrote ${items.length} clients to ${path}. The file contains their credentials.` };
        }
    });

    register(server, {
        name: 'import_clients',
        title: 'Import clients from a file',
        description: 'Create clients from a file written by export_clients. Existing emails are skipped and reported.',
        kind: 'destroy',
        input: { filePath },
        run: async ({ filePath: path }) => {
            const data = await readFile(checkPath(path), 'utf8');
            let items: unknown;
            try {
                items = JSON.parse(data);
            } catch {
                // The parse error would quote the file, which may hold credentials.
                throw new Error('The file is not valid JSON');
            }
            if (!Array.isArray(items)) throw new Error('The file does not hold a list of clients');
            return panel.post('/clients/import', { data });
        }
    });

    register(server, {
        name: 'import_inbound',
        title: 'Import an inbound',
        description: 'Create an inbound from an exported inbound object, including its clients.',
        kind: 'destroy',
        input: { inbound: z.record(z.unknown()).describe('Inbound as exported by the panel or returned by get_inbound') },
        run: ({ inbound }) => panel.postForm('/inbounds/import', { data: JSON.stringify(inbound) })
    });

    register(server, {
        name: 'get_all_inbound_links',
        title: 'Get every share link',
        description: 'Share links of every client on every inbound. The links contain credentials.',
        kind: 'read',
        input: {},
        run: () => panel.get('/inbounds/allLinks')
    });

    register(server, {
        name: 'download_database_backup',
        title: 'Download a database backup',
        description: 'Save a full panel database backup to a new file. It holds every credential and setting.',
        kind: 'write',
        input: { filePath },
        run: async ({ filePath: path }) => {
            checkPath(path);
            const data = (await panel.getFile('/server/getDb')) as Buffer;
            // A refusal arrives as JSON instead of a database.
            if (!data?.length || data.subarray(0, 1).toString() === '{') {
                throw new Error('The panel did not return a database file');
            }
            await save(path, data);
            return { success: true, msg: `Wrote ${data.length} bytes to ${path}. Keep it private.` };
        }
    });

    register(server, {
        name: 'update_panel',
        title: 'Check for or install a panel update',
        description: 'Check whether a newer 3x-ui release exists (check), see how the last update went (status), or update and restart the panel (install).',
        kind: 'destroy',
        input: { action: z.enum(['check', 'status', 'install']) },
        run: async ({ action }) => {
            if (action === 'check') return panel.get('/server/getPanelUpdateInfo');
            if (action === 'status') return panel.get('/server/getUpdateStatus');
            return panel.postForm('/server/updatePanel', { dev: 'false' });
        }
    });
}
