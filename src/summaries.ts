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

export function summarizeClients(response: unknown): unknown {
    return mapItems(response, (client) => ({
        ...pick(client, [
            'email', 'enable', 'inboundIds', 'group', 'comment', 'flow',
            'totalGB', 'expiryTime', 'limitIp', 'createdAt', 'updatedAt'
        ]),
        ...(client.traffic ? { traffic: pick(client.traffic, ['up', 'down', 'lastOnline']) } : {})
    }));
}
