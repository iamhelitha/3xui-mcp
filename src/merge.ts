import { panel } from './panel.js';

type JsonObject = Record<string, unknown>;

/**
 * The panel's update routes replace the whole object, so read the stored one
 * first and apply only the given changes on top.
 */
export async function readAndMerge(
    read: { path: string; method?: 'get' | 'post' },
    changes: JsonObject
): Promise<JsonObject> {
    const response = (await panel[read.method ?? 'get'](read.path)) as { success?: boolean; msg?: string; obj?: unknown };
    if (response.success === false || !response.obj || typeof response.obj !== 'object') {
        throw new Error(`Could not read the current value${response.msg ? `: ${response.msg}` : ''}`);
    }
    return { ...(response.obj as JsonObject), ...changes };
}
