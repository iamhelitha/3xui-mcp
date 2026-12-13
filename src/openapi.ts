// Trims the panel's OpenAPI document (several hundred KB) to what one agent turn
// can hold: an index of routes, or a few routes with the schemas they use.

type JsonObject = Record<string, unknown>;

export interface OpenApiDoc {
    paths?: Record<string, Record<string, JsonObject>>;
    components?: { schemas?: Record<string, unknown> };
}

const API_PREFIX = '/panel/api';
// Roughly 10k tokens. MCP clients truncate or refuse much larger results.
const DETAIL_BUDGET = 32 * 1024;

export function describeOpenApi(doc: OpenApiDoc, prefix = ''): string {
    const paths = doc.paths ?? {};
    let wanted = prefix.trim();
    if (wanted && !wanted.startsWith('/')) {
        wanted = `/${wanted}`;
    }
    if (wanted.startsWith(API_PREFIX)) {
        wanted = wanted.slice(API_PREFIX.length);
    }

    const routes = Object.keys(paths)
        .filter((route) => route.startsWith(`${API_PREFIX}${wanted}`))
        .sort();
    if (routes.length === 0) {
        throw new Error(`No routes under ${API_PREFIX}${wanted}`);
    }

    const index = () => routes
        .flatMap((route) => Object.entries(paths[route]).map(
            ([method, op]) => `${method.toUpperCase()} ${route.slice(API_PREFIX.length)} - ${String(op.summary ?? '')}`
        ))
        .join('\n');
    if (!wanted) {
        return index();
    }

    const operations = Object.fromEntries(routes.map((route) => [route.slice(API_PREFIX.length), paths[route]]));
    const schemas: JsonObject = {};
    const pending = [JSON.stringify(operations)];
    while (pending.length > 0) {
        for (const [, name] of pending.pop()!.matchAll(/"#\/components\/schemas\/([^"]+)"/g)) {
            const schema = doc.components?.schemas?.[name];
            if (schema !== undefined && !(name in schemas)) {
                schemas[name] = schema;
                pending.push(JSON.stringify(schema));
            }
        }
    }

    const detail = JSON.stringify({ paths: operations, schemas });
    if (detail.length > DETAIL_BUDGET && routes.length > 1) {
        return `${routes.length} routes match ${wanted}, too many to describe at once. `
            + `Call again with one route's path as the prefix:\n${index()}`;
    }
    return detail;
}
