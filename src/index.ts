#!/usr/bin/env node
import { createRequire } from 'node:module';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { parseToolsets, registerToolsets } from './toolsets.js';

// The release workflow sets the version in package.json from the tag.
const { version } = createRequire(import.meta.url)('../package.json') as { version: string };
const server = new McpServer({ name: '3xui-mcp', version });

async function main(): Promise<void> {
    registerToolsets(server, parseToolsets(process.env.THREEXUI_TOOLSETS));
    const transport = new StdioServerTransport();
    await server.connect(transport);
}

main().catch((error: unknown) => {
    console.error('3xui-mcp failed to start:', error);
    process.exit(1);
});
