// List results are built from an explicit set of fields, so that credentials
// (UUIDs, passwords, private keys, subscription IDs) never come along, including
// ones a newer panel may add. get_inbound and get_client return full records.

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject {
    if (typeof value === 'string') {
        try {
            return asObject(JSON.parse(value));
        } catch {
            return {};
        }
    }
    return value && typeof value === 'object' ? (value as JsonObject) : {};
}

function pick(source: unknown, keys: string[]): JsonObject {
    const record = asObject(source);
    return Object.fromEntries(keys.filter((key) => record[key] !== undefined).map((key) => [key, record[key]]));
}

function mapItems(response: unknown, summarize: (item: JsonObject) => JsonObject): unknown {
    const envelope = asObject(response);
    return Array.isArray(envelope.obj)
        ? { ...envelope, obj: envelope.obj.map((item) => summarize(asObject(item))) }
        : { ...envelope, obj: [] };
}

export function summarizeInbounds(response: unknown): unknown {
    return mapItems(response, (inbound) => {
        const stream = asObject(inbound.streamSettings);
        const clients = asObject(inbound.settings).clients;
        return {
            ...pick(inbound, [
                'id', 'remark', 'protocol', 'listen', 'port', 'enable', 'tag',
                'up', 'down', 'total', 'expiryTime', 'trafficReset', 'nodeId'
            ]),
            ...pick(stream, ['network', 'security']),
            clients: (Array.isArray(clients) ? clients : []).map((client) => pick(client, ['email', 'enable', 'comment']))
        };
    });
}

function summarizeClient(client: JsonObject): JsonObject {
    return {
        ...pick(client, [
            'email', 'enable', 'inboundIds', 'group', 'comment', 'flow',
            'totalGB', 'expiryTime', 'limitIp', 'createdAt', 'updatedAt'
        ]),
        ...(client.traffic ? { traffic: pick(client.traffic, ['up', 'down', 'lastOnline']) } : {})
    };
}

export function summarizeClients(response: unknown): unknown {
    return mapItems(response, summarizeClient);
}

/** One page of clients, with the panel's totals. */
export function summarizeClientPage(response: unknown): unknown {
    const envelope = asObject(response);
    const page = asObject(envelope.obj);
    const items = Array.isArray(page.items) ? page.items : [];
    return {
        ...envelope,
        obj: {
            ...pick(page, ['total', 'filtered', 'page', 'pageSize']),
            items: items.map((item) => summarizeClient(asObject(item)))
        }
    };
}
