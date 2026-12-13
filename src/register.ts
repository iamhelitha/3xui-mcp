import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { respond } from './format.js';

/** read: no side effects. write: adds or checks something. destroy: changes or removes. */
type Kind = 'read' | 'write' | 'destroy';

const ANNOTATIONS = {
    read: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    write: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    destroy: { readOnlyHint: false, destructiveHint: true, openWorldHint: true }
};

export interface ToolDefinition<S extends z.ZodRawShape> {
    name: string;
    title: string;
    description: string;
    kind: Kind;
    input: S;
    run: (args: z.objectOutputType<S, z.ZodTypeAny>) => Promise<unknown>;
    hint?: string;
    shape?: (response: unknown) => unknown;
}

export function register<S extends z.ZodRawShape>(server: McpServer, tool: ToolDefinition<S>): void {
    const handler = (args: unknown): Promise<CallToolResult> => respond(
        async () => tool.run(args as z.objectOutputType<S, z.ZodTypeAny>),
        tool.hint,
        tool.shape
    );
    server.registerTool(
        tool.name,
        {
            title: tool.title,
            description: tool.description,
            inputSchema: tool.input as z.ZodRawShape,
            annotations: ANNOTATIONS[tool.kind]
        },
        handler
    );
}

/** Throws unless exactly one of the named arguments was given. */
export function exactlyOne(args: Record<string, unknown>): string {
    const given = Object.keys(args).filter((key) => {
        const value = args[key];
        return value !== undefined && value !== false && value !== '' && !(Array.isArray(value) && value.length === 0);
    });
    if (given.length !== 1) {
        throw new Error(`Pass exactly one of: ${Object.keys(args).join(', ')}`);
    }
    return given[0];
}
