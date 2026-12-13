import type ThreeXUI from '3xui-api-client';

type JsonObject = Record<string, unknown>;

interface Envelope {
    success?: boolean;
    msg?: string;
    obj?: unknown;
}

const BYTES_PER_GB = 1024 ** 3;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface ClientChanges {
    totalGB?: number;
    expiryTime?: number;
    expiryDays?: number;
    limitIp?: number;
    enable?: boolean;
}

function asObject(value: unknown): JsonObject {
    return (typeof value === 'string' ? JSON.parse(value) : value) as JsonObject;
}

function unwrap(response: unknown, action: string): JsonObject {
    const { success, msg, obj } = (response ?? {}) as Envelope;
    if (success === false || !obj) {
        throw new Error(`Failed to ${action}${msg ? `: ${msg}` : ''}`);
    }
    return obj as JsonObject;
}

/**
 * Changes a client's limits, expiry or state and keeps the rest of its record.
 *
 * Not `updateClientWithCredentials`: through 3xui-api-client 3.2.1 that helper
 * reports success but never sends `expiryTime`.
 */
export async function updateClient(
    api: ThreeXUI,
    clientId: string,
    inboundId: number,
    changes: ClientChanges
) {
    if (changes.expiryTime !== undefined && changes.expiryDays !== undefined) {
        throw new Error('Pass either expiryTime or expiryDays, not both');
    }

    const inbound = unwrap(await api.getInbound(inboundId), `get inbound ${inboundId}`);
    const clients = (asObject(inbound.settings).clients ?? []) as JsonObject[];
    const match = clients.find((c) => c.id === clientId || c.password === clientId);
    if (!match) {
        throw new Error(`Client with ID ${clientId} not found in inbound ${inboundId}`);
    }
    const email = match.email as string | undefined;
    if (!email) {
        throw new Error(`Client with ID ${clientId} has no email, so the panel cannot update it`);
    }

    const current = unwrap(await api.getClient(email), `load client ${email}`).client as JsonObject | undefined;
    if (!current) {
        throw new Error(`Failed to load client ${email}`);
    }

    // Older panels replace the whole row, so every stored field is sent back.
    // The read-only row `id` and the string-typed `allowedIPs` fail the panel's
    // validation if echoed.
    const { id: _rowId, allowedIPs: _allowedIPs, ...record } = current;

    const totalBytes = changes.totalGB !== undefined
        ? Math.round(changes.totalGB * BYTES_PER_GB)
        : Number(record.totalGB ?? 0);
    const expiryTime = changes.expiryDays !== undefined
        ? Date.now() + changes.expiryDays * MS_PER_DAY
        : changes.expiryTime ?? record.expiryTime;

    const next = {
        ...record,
        limitIp: changes.limitIp ?? record.limitIp,
        enable: changes.enable ?? record.enable,
        expiryTime,
        totalGB: totalBytes
    };

    // updateModernClient multiplies totalGB by BYTES_PER_GB. Dividing by the
    // same power of two first round-trips the byte count exactly.
    const result = await api.updateModernClient(email, {
        ...next,
        totalGB: totalBytes / BYTES_PER_GB
    } as Parameters<ThreeXUI['updateModernClient']>[1]);

    return { ...result, updatedOptions: next };
}

/**
 * Applies `changes` on top of the stored inbound. The panel's update route
 * overwrites every field, so anything left out of the request is reset.
 */
export async function updateInbound(api: ThreeXUI, id: number, changes: JsonObject) {
    const current = unwrap(await api.getInbound(id), `get inbound ${id}`);
    // Traffic rows are read-only here and can be large.
    const { clientStats: _clientStats, fallbackParent: _fallbackParent, ...stored } = current;
    const provided = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
    const next: JsonObject = { ...stored, ...provided };
    // Some inbounds have no port. The library rejects 0, and the panel reads an
    // absent port as 0.
    if (next.port === 0) {
        delete next.port;
    }
    return api.updateInbound(id, next as unknown as Parameters<ThreeXUI['updateInbound']>[1]);
}
