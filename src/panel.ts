import { getClient } from './client.js';

// The library has no public method for an arbitrary route. Its request method
// is used so that both auth modes, CSRF and session renewal keep working.
interface RawRequester {
    _request(
        method: string,
        path: string,
        data?: unknown,
        headers?: Record<string, string>,
        options?: { responseType: 'arraybuffer' }
    ): Promise<unknown>;
}

function send(method: string, path: string, data?: unknown, headers?: Record<string, string>): Promise<unknown> {
    return (getClient() as unknown as RawRequester)._request(method, `/panel/api${path}`, data, headers);
}

export const panel = {
    send,
    get: (path: string) => send('get', path),
    post: (path: string, body?: unknown) => send('post', path, body),
    /** For routes that answer with a file. */
    getFile: (path: string) =>
        (getClient() as unknown as RawRequester)._request('get', `/panel/api${path}`, undefined, {}, { responseType: 'arraybuffer' }),
    /** For routes that read form values instead of JSON. Pass pairs to repeat a field. */
    postForm: (path: string, fields: Record<string, string> | Array<[string, string]>) =>
        send('post', path, new URLSearchParams(fields).toString(), { 'Content-Type': 'application/x-www-form-urlencoded' })
};

/** Encodes one path segment, such as a client email. */
export const segment = (value: string | number) => encodeURIComponent(String(value));
