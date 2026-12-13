import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

/** Wraps a resolved API payload as MCP tool text content. */
export function ok(data: unknown): CallToolResult {
    return {
        content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }]
    };
}

/** Wraps a caught error as MCP tool error content, guiding the agent toward a fix. */
export function fail(error: unknown, hint?: string): CallToolResult {
    const message = error instanceof Error ? error.message : String(error);
    const text = hint ? `${message}\n\nHint: ${hint}` : message;
    return {
        content: [{ type: 'text', text }],
        isError: true
    };
}

/**
 * Runs a panel call and reports both a thrown error and a `success: false`
 * answer as a tool error. `shape` rewrites a successful response before it is
 * returned.
 */
export async function respond<T>(
    call: () => Promise<T>,
    hint?: string,
    shape: (response: T) => unknown = (response) => response
): Promise<CallToolResult> {
    try {
        const response = await call();
        const { success, msg, message } = (response ?? {}) as { success?: boolean; msg?: string; message?: string };
        if (success === false) {
            return fail(new Error(msg || message || 'The panel refused the request'), hint);
        }
        return ok(shape(response));
    } catch (error) {
        return fail(error, hint);
    }
}
