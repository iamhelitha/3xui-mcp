#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { parseToolsets, registerToolsets } from './toolsets.js';

const server = new McpServer({ name: '3xui-mcp', version: '0.1.2' });

async function main(): Promise<void> {
    registerToolsets(server, parseToolsets(process.env.THREEXUI_TOOLSETS));
    const transport = new StdioServerTransport();
    await server.connect(transport);
}

main().catch((error: unknown) => {
    console.error('3xui-mcp failed to start:', error);
    process.exit(1);
});
