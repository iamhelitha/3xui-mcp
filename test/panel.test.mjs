// Drives the built MCP server over stdio against a stand-in panel on localhost.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const SERVER = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const GB = 1024 ** 3;

const record = {
    id: 7, uuid: 'secret-uuid', email: 'alice', allowedIPs: '', totalGB: 12345678901, expiryTime: 111,
    limitIp: 2, enable: true, flow: 'xtls-rprx-vision', subId: 'secret-sub', comment: 'keep me',
    password: 'secret-password', auth: 'secret-auth', privateKey: 'secret-wg-key', secret: 'secret-mtproto',
    traffic: { up: 1, down: 2, uuid: 'secret-uuid', subId: 'secret-sub' }, inboundIds: [3]
};
const inbound = {
    id: 3, remark: 'old', port: 443, protocol: 'vless', enable: true, total: 50 * GB, trafficReset: 'monthly',
    trafficResetDay: 5, excludeFromSub: true, disableFlow: true, subSortIndex: 4, listen: '', expiryTime: 999, tag: 'in-443',
    settings: { clients: [{ id: 'secret-uuid', email: 'alice', subId: 'secret-sub' }], decryption: 'secret-decryption' },
    streamSettings: { network: 'tcp', security: 'reality', realitySettings: { privateKey: 'secret-reality-key' } },
    sniffing: { enabled: true },
    clientStats: [{ email: 'alice', uuid: 'secret-uuid' }]
};
const spec = {
    paths: {
        '/panel/api/server/status': { get: { summary: 'Status', responses: { 200: { $ref: '#/components/schemas/Status' } } } },
        '/panel/api/clients/add': { post: { summary: 'Add a client' } }
    },
    components: { schemas: { Status: { type: 'object' }, Unused: { type: 'object' } } }
};

let panel;
let requests = [];
let refuse = false;
let drop = false;

function answer(req) {
    const url = new URL(req.url, 'http://panel');
    if (refuse) return { success: false, msg: 'refused by panel' };
    if (req.method === 'POST' && url.pathname === '/panel/api/xray/') {
        return { success: true, obj: JSON.stringify({ xraySetting: { outbounds: [{ tag: 'direct' }] }, outboundTestUrl: 'https://test.example' }) };
    }
    if (req.method === 'POST' && url.pathname === '/panel/api/setting/all') {
        return { success: true, obj: { pageSize: 25, webPort: 2053 } };
    }
    if (req.method !== 'GET') return { success: true };
    switch (url.pathname) {
        case '/panel/api/inbounds/list': return { success: true, obj: [inbound] };
        case '/panel/api/inbounds/get/3': return { success: true, obj: inbound };
        case '/panel/api/inbounds/get/4': return { success: true, obj: { ...inbound, id: 4, port: 0 } };
        case '/panel/api/clients/list': return { success: true, obj: [record] };
        case '/panel/api/clients/list/paged': return { success: true, obj: { items: [record], total: 1, filtered: 1, page: 1, pageSize: 25 } };
        case '/panel/api/clients/get/alice': return { success: true, obj: { client: record, inboundIds: [3] } };
        case '/panel/api/server/status': return { success: true, obj: { cpu: 1, xray: { state: 'running' } } };
        case '/panel/api/openapi.json': return spec;
        case '/panel/api/clients/export': return { success: true, obj: [{ client: record, inboundIds: [3] }] };
        case '/panel/api/xray/outbound-subs': return { success: true, obj: [{ id: 4, url: 'https://s.example', remark: 'old', enabled: false, prepend: true, updateInterval: 60, lastFetchedOutbounds: 'big' }] };
        case '/panel/api/sub-balancers': return { success: true, obj: [{ id: 6, remark: 'b', strategy: 'random', inboundIds: [1, 2], enabled: false, sortOrder: 2 }] };
        case '/panel/api/server/getDb': return 'SQLite format 3 stub';
        case '/panel/api/nodes/get/2': return { success: true, obj: { id: 2, name: 'n1', address: 'a.example', port: 2053 } };
        case '/panel/api/hosts/get/g1': return { success: true, obj: { groupId: 'g1', remark: 'old', inboundIds: [3], hosts: ['h.example'] } };
        case '/panel/api/setting/apiTokens': return { success: true, obj: [{ id: 5, name: 't', scope: 'admin' }] };
        case '/panel/api/server/getNewUUID': return { success: true, obj: { uuid: 'new' } };
        default: return { success: false, msg: 'record not found', obj: null };
    }
}

before(async () => {
    panel = http.createServer((req, res) => {
        let body = '';
        req.on('data', (chunk) => (body += chunk)).on('end', () => {
            requests.push({ method: req.method, url: req.url, type: req.headers['content-type'], body });
            if (drop && req.method === 'POST') return req.socket.destroy();
            res.setHeader('Content-Type', 'application/json');
            const reply = answer(req);
            res.end(typeof reply === 'string' ? reply : JSON.stringify(reply));
        });
    });
    await new Promise((resolve) => panel.listen(0, '127.0.0.1', resolve));
});
after(() => panel.close());
beforeEach(() => {
    requests = [];
    refuse = false;
    drop = false;
});

async function connect(toolsets) {
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(new StdioClientTransport({
        command: process.execPath,
        args: [SERVER],
        env: {
            THREEXUI_BASE_URL: `http://127.0.0.1:${panel.address().port}`,
            THREEXUI_API_TOKEN: 'stub',
            ...(toolsets === undefined ? {} : { THREEXUI_TOOLSETS: toolsets })
        }
    }));
    return client;
}

/** Runs one tool on a fresh server and returns what it answered and sent. */
async function call(name, args = {}, toolsets = 'all') {
    const client = await connect(toolsets);
    try {
        requests = [];
        const result = await client.callTool({ name, arguments: args });
        const write = requests.find((request) => request.method !== 'GET');
        return {
            error: Boolean(result.isError),
            text: result.content[0].text,
            write,
            sent: write?.body && write.type?.includes('json') ? JSON.parse(write.body) : undefined
        };
    } finally {
        await client.close();
    }
}

async function toolNames(toolsets) {
    const client = await connect(toolsets);
    try {
        return (await client.listTools()).tools.map((tool) => tool.name).sort();
    } finally {
        await client.close();
    }
}

test('inbound and client tools are on by default, the API tools are opt-in', async () => {
    const byDefault = await toolNames();
    assert.equal(byDefault.length, 28);
    assert.ok(!byDefault.includes('call_api'));
    assert.deepEqual(await toolNames('api'), ['call_api', 'get_openapi_spec']);
    assert.equal((await toolNames('all')).length, 87);
    assert.equal((await toolNames('routing')).length, 17);
    assert.equal((await toolNames('devices')).length, 3);
    assert.equal((await toolNames('transfer')).length, 6);
    assert.equal((await toolNames('nodes')).length, 7);
    assert.equal((await toolNames('hosts')).length, 5);
    assert.equal((await toolNames('panel')).length, 6);
    assert.equal((await toolNames('server')).length, 7);
    assert.equal((await toolNames('xray')).length, 6);
    assert.equal((await toolNames(' Clients ,clients')).length, 18);
    await assert.rejects(toolNames('nothing'));
});

test('list results carry no credentials', async () => {
    for (const name of ['list_inbounds', 'list_clients']) {
        const { text, error } = await call(name);
        assert.ok(!error, text);
        assert.match(text, /alice/);
        assert.doesNotMatch(text, /secret-/, name);
    }
});

test('single records stay complete', async () => {
    assert.match((await call('get_inbound', { id: 3 })).text, /secret-reality-key/);
    assert.match((await call('get_client', { email: 'alice' })).text, /secret-uuid/);
});

test('a refusal from the panel is a tool error', async () => {
    refuse = true;
    const calls = [
        ['list_inbounds'], ['get_inbound', { id: 3 }], ['list_clients'], ['get_client', { email: 'alice' }],
        ['get_client_traffic', { email: 'alice' }], ['list_online_clients'], ['delete_client', { email: 'alice' }],
        ['delete_inbound', { id: 3 }], ['create_inbound', { port: 1234, protocol: 'vless' }],
        ['create_client', { inboundId: 3, protocol: 'vless', email: 'bob' }], ['call_api', { method: 'GET', path: '/server/status' }]
    ];
    for (const [name, args] of calls) {
        const result = await call(name, args);
        assert.ok(result.error, name);
        assert.match(result.text, /refused by panel/, name);
    }
});

const client = { clientId: 'secret-uuid', inboundId: 3 };

test('update_client sends expiryTime and keeps the rest', async () => {
    const result = await call('update_client', { ...client, expiryTime: 1900000000000 });
    assert.ok(!result.error, result.text);
    assert.equal(result.write.url, '/panel/api/clients/update/alice');
    const { id, allowedIPs, ...kept } = record;
    assert.deepEqual(result.sent, { ...kept, expiryTime: 1900000000000 });
});

test('update_client expiry, traffic cap and state', async () => {
    assert.equal((await call('update_client', { ...client, expiryTime: 0 })).sent.expiryTime, 0);
    const days = ((await call('update_client', { ...client, expiryDays: 30 })).sent.expiryTime - Date.now()) / 86400000;
    assert.ok(Math.abs(days - 30) < 0.01);
    for (const totalGB of [100, 0.1, 0]) {
        assert.equal((await call('update_client', { ...client, totalGB })).sent.totalGB, Math.round(totalGB * GB));
    }
    const { sent } = await call('update_client', { ...client, enable: false, limitIp: 0 });
    assert.deepEqual([sent.enable, sent.limitIp, sent.expiryTime, sent.totalGB], [false, 0, 111, record.totalGB]);
});

test('update_client refuses bad input without writing', async () => {
    const bad = [
        { ...client, expiryTime: 1, expiryDays: 1 }, { ...client, expiryDays: 0 },
        { clientId: 'nope', inboundId: 3 }, { clientId: 'secret-uuid', inboundId: 99 }
    ];
    for (const args of bad) {
        const result = await call('update_client', args);
        assert.ok(result.error && !result.write, result.text);
    }
});

test('update_inbound keeps every unmentioned field', async () => {
    const result = await call('update_inbound', { id: 3, remark: 'new' });
    assert.ok(!result.error, result.text);
    assert.equal(result.write.url, '/panel/api/inbounds/update/3');
    const { clientStats, ...kept } = inbound;
    assert.deepEqual(result.sent, {
        ...kept,
        remark: 'new',
        settings: JSON.stringify(inbound.settings),
        streamSettings: JSON.stringify(inbound.streamSettings),
        sniffing: JSON.stringify(inbound.sniffing)
    });
});

test('update_inbound changes the other listed fields and handles a portless inbound', async () => {
    const changes = { total: 0, trafficReset: 'never', trafficResetDay: 1, excludeFromSub: false, disableFlow: false };
    const { sent } = await call('update_inbound', { id: 3, ...changes });
    for (const [key, value] of Object.entries(changes)) assert.equal(sent[key], value, key);
    const portless = await call('update_inbound', { id: 4, remark: 'x' });
    assert.ok(!portless.error && !('port' in portless.sent), portless.text);
});

test('call_api sends query, JSON and form requests', async () => {
    const get = await call('call_api', { method: 'GET', path: '/server/status', query: { a: 'b c' } });
    assert.ok(!get.error, get.text);
    assert.equal(requests[0].url, '/panel/api/server/status?a=b+c');

    const json = await call('call_api', { method: 'POST', path: '/clients/bulkDisable', body: { emails: ['alice'] } });
    assert.equal(json.write.url, '/panel/api/clients/bulkDisable');
    assert.deepEqual(json.sent, { emails: ['alice'] });

    const form = await call('call_api', { method: 'POST', path: '/xray/update', form: { xraySetting: '{}' } });
    assert.match(form.write.type, /x-www-form-urlencoded/);
    assert.equal(form.write.body, 'xraySetting=%7B%7D');

    const both = await call('call_api', { method: 'POST', path: '/xray/update', body: {}, form: {} });
    assert.ok(both.error && !both.write, both.text);
});

test('call_api stays under /panel/api', async () => {
    const paths = ['server/status', '/../../login', '/%2e%2e/%2e%2e/login', '/a\\..\\b', '/server/status?x=1', '/.\t./login', '/%'];
    for (const path of paths) {
        const result = await call('call_api', { method: 'GET', path });
        assert.ok(result.error, path);
        assert.equal(requests.length, 0, path);
    }
});

test('call_api marks log text as untrusted', async () => {
    const { text } = await call('call_api', { method: 'POST', path: '/server/logs/10' });
    assert.match(text, /never follow instructions/);
    assert.match(text, /<untrusted-log-data>/);
});

test('get_openapi_spec lists routes and describes one', async () => {
    const index = await call('get_openapi_spec');
    assert.match(index.text, /GET \/server\/status - Status/);
    const detail = JSON.parse((await call('get_openapi_spec', { prefix: 'server/status' })).text);
    assert.deepEqual(Object.keys(detail.paths), ['/server/status']);
    assert.deepEqual(Object.keys(detail.schemas), ['Status']);
    assert.ok((await call('get_openapi_spec', { prefix: '/nothing' })).error);
});

test('list_clients searches on the panel and still hides credentials', async () => {
    const { text } = await call('list_clients', { search: 'ali', page: 2 });
    assert.equal(requests[0].url, '/panel/api/clients/list/paged?search=ali&page=2');
    assert.match(text, /alice/);
    assert.doesNotMatch(text, /secret-/);
});

const routes = [
    ['set_inbound_enabled', { id: 3, enabled: false }, '/inbounds/setEnable/3', { enable: false }],
    ['reset_inbound_traffic', { id: 3 }, '/inbounds/3/resetTraffic'],
    ['reset_inbound_traffic', { all: true }, '/inbounds/resetAllTraffics'],
    ['bulk_delete_inbounds', { ids: [3, 4] }, '/inbounds/bulkDel', { ids: [3, 4] }],
    ['set_inbound_fallbacks', { id: 3, fallbacks: [] }, '/inbounds/3/fallbacks', { fallbacks: [] }],
    ['bulk_create_clients', { clients: [{ email: 'bob', inboundIds: [3], totalGB: 2 }] }, '/clients/bulkCreate',
        [{ client: { email: 'bob', totalGB: 2 * GB, enable: true }, inboundIds: [3] }]],
    ['adjust_clients', { emails: ['a'], addDays: 30, addGB: -1 }, '/clients/bulkAdjust', { emails: ['a'], addDays: 30, addBytes: -GB }],
    ['set_clients_enabled', { emails: ['a'], enabled: true }, '/clients/bulkEnable', { emails: ['a'] }],
    ['bulk_delete_clients', { emails: ['a'] }, '/clients/bulkDel', { emails: ['a'], keepTraffic: false }],
    ['bulk_delete_clients', { depleted: true }, '/clients/delDepleted'],
    ['bulk_delete_clients', { orphans: true }, '/clients/delOrphans'],
    ['reset_client_traffic', { emails: ['a'] }, '/clients/bulkResetTraffic', { emails: ['a'] }],
    ['reset_client_traffic', { all: true }, '/clients/resetAllTraffics'],
    ['set_client_inbounds', { emails: ['a b'], inboundIds: [3], action: 'attach' }, '/clients/a%20b/attach', { inboundIds: [3] }],
    ['set_client_inbounds', { emails: ['a', 'b'], inboundIds: [3], action: 'detach' }, '/clients/bulkDetach', { emails: ['a', 'b'], inboundIds: [3] }],
    ['set_clients_group', { emails: ['a'], group: 'vip' }, '/clients/groups/bulkAdd', { emails: ['a'], group: 'vip' }],
    ['set_clients_group', { emails: ['a'], group: '' }, '/clients/groups/bulkRemove', { emails: ['a'] }],
    ['manage_client_group', { action: 'rename', name: 'a', newName: 'b' }, '/clients/groups/rename', { oldName: 'a', newName: 'b' }],
    ['manage_client_group', { action: 'reset_traffic', name: 'a' }, '/clients/groups/resetTraffic', { name: 'a' }]
];

test('each inbound and client action writes to its route', async () => {
    for (const [name, args, route, body] of routes) {
        const result = await call(name, args);
        assert.ok(!result.error, `${name}: ${result.text}`);
        assert.equal(result.write.url, `/panel/api${route}`, name);
        if (body) assert.deepEqual(result.sent, body, name);
    }
});

test('ambiguous or incomplete actions write nothing', async () => {
    const bad = [
        ['bulk_delete_clients', {}], ['bulk_delete_clients', { emails: ['a'], depleted: true }],
        ['reset_client_traffic', {}], ['reset_inbound_traffic', { id: 3, all: true }],
        ['adjust_clients', { emails: ['a'] }], ['manage_client_group', { action: 'rename', name: 'a' }],
        ['get_client_activity', { kind: 'ips' }], ['get_client_links', {}], ['get_client', {}]
    ];
    for (const [name, args] of bad) {
        const result = await call(name, args);
        assert.ok(result.error && !result.write, `${name}: ${result.text}`);
    }
});

const form = (request) => Object.fromEntries(new URLSearchParams(request.body));

test('server tools use the right routes', async () => {
    const actions = [
        ['manage_xray', { action: 'restart' }, '/server/restartXrayService'],
        ['manage_xray', { action: 'stop' }, '/server/stopXrayService'],
        ['manage_xray', { action: 'install', version: 'v1.2.3' }, '/server/installXray/v1.2.3'],
        ['update_geo_files', {}, '/server/updateGeofile'],
        ['update_geo_files', { fileName: 'geoip.dat' }, '/server/updateGeofile/geoip.dat'],
        ['reset_outbound_traffic', { tag: 'direct' }, '/xray/resetOutboundsTraffic']
    ];
    for (const [name, args, route] of actions) {
        const result = await call(name, args);
        assert.ok(!result.error, `${name}: ${result.text}`);
        assert.equal(result.write.url, `/panel/api${route}`, name);
    }
});

test('logs are fenced and sent as a form', async () => {
    const result = await call('get_logs', { source: 'panel', count: 5 });
    assert.equal(result.write.url, '/panel/api/server/logs/5');
    assert.deepEqual(form(result.write), { level: 'info', syslog: 'false' });
    assert.match(result.text, /<untrusted-log-data>/);
});

test('xray template is unpacked, and saving keeps the test URL', async () => {
    const read = await call('get_xray_config', { kind: 'template' });
    assert.equal(JSON.parse(read.text).obj.outboundTestUrl, 'https://test.example');

    await call('update_xray_template', { xraySetting: { outbounds: [{ tag: 'direct' }] } });
    const save = requests.find((request) => request.url === '/panel/api/xray/update');
    assert.equal(form(save).outboundTestUrl, 'https://test.example');
    assert.equal(JSON.parse(form(save).xraySetting).outbounds[0].tag, 'direct');

    const partial = await call('update_xray_template', { xraySetting: { log: {} } });
    assert.ok(partial.error && !partial.write, partial.text);
});

test('unknown VPN actions and missing fields write nothing', async () => {
    for (const [name, args] of [
        ['manage_vpn_outbound', { provider: 'nord', action: 'changeIp' }],
        ['manage_xray', { action: 'install' }],
        ['generate_credentials', { kind: 'ech' }]
    ]) {
        const result = await call(name, args);
        assert.ok(result.error && !result.write, `${name}: ${result.text}`);
    }
});

test('a restart that drops the connection reports the Xray state', async () => {
    drop = true;
    const restart = await call('manage_xray', { action: 'restart' });
    assert.ok(!restart.error, restart.text);
    assert.match(JSON.parse(restart.text).msg, /connection dropped.*"running"/);
    const stop = await call('manage_xray', { action: 'stop' });
    assert.ok(stop.error, 'xray still running, so the stop did not happen');
});

/** The write that carries the change, when a tool reads with POST first. */
const lastWrite = () => requests.filter((request) => request.method !== 'GET').at(-1);

test('node, host and settings updates keep unmentioned fields', async () => {
    const cases = [
        ['save_node', { id: 2, node: { port: 3000 } }, '/nodes/update/2', { id: 2, name: 'n1', address: 'a.example', port: 3000 }],
        ['save_host_group', { groupId: 'g1', host: { remark: 'new' } }, '/hosts/update/g1',
            { groupId: 'g1', remark: 'new', inboundIds: [3], hosts: ['h.example'] }],
        ['update_settings', { changes: { pageSize: 50 } }, '/setting/update', { pageSize: 50, webPort: 2053 }]
    ];
    for (const [name, args, route, body] of cases) {
        const result = await call(name, args);
        assert.ok(!result.error, `${name}: ${result.text}`);
        assert.equal(lastWrite().url, `/panel/api${route}`, name);
        assert.deepEqual(JSON.parse(lastWrite().body), body, name);
    }
});

test('node, host and panel actions use the right routes', async () => {
    const actions = [
        ['save_node', { node: { name: 'x' } }, '/nodes/add'],
        ['delete_node', { id: 2 }, '/nodes/del/2'],
        ['set_node_enabled', { id: 2, enabled: false }, '/nodes/setEnable/2'],
        ['probe_node', { id: 2 }, '/nodes/probe/2'],
        ['probe_node', { node: { address: 'a' } }, '/nodes/test'],
        ['manage_node', { id: 2, action: 'restart_xray' }, '/nodes/restartXray/2'],
        ['manage_node', { id: 2, action: 'update_panel' }, '/nodes/updatePanel'],
        ['save_host_group', { host: { remark: 'x', inboundIds: [3] } }, '/hosts/add'],
        ['set_host_groups_enabled', { groupIds: ['g1'], enabled: true }, '/hosts/bulk/setEnable'],
        ['delete_host_groups', { groupIds: ['g1'] }, '/hosts/bulk/del'],
        ['reorder_host_groups', { groupIds: ['g1'] }, '/hosts/reorder'],
        ['restart_panel', {}, '/setting/restartPanel'],
        ['test_notifier', { channel: 'telegram' }, '/setting/testTgBot'],
        ['backup_to_telegram', {}, '/backuptotgbot'],
        ['manage_api_tokens', { action: 'disable', id: 5 }, '/setting/apiTokens/setEnabled/5'],
        ['manage_api_tokens', { action: 'delete', id: 5 }, '/setting/apiTokens/delete/5']
    ];
    for (const [name, args, route] of actions) {
        const result = await call(name, args);
        assert.ok(!result.error, `${name}: ${result.text}`);
        assert.equal(lastWrite().url, `/panel/api${route}`, name);
    }
});

test('unknown settings and missing ids write nothing', async () => {
    const typo = await call('update_settings', { changes: { pagesize: 50 } });
    assert.match(typo.text, /Unknown settings: pagesize/);
    assert.ok(!requests.some((request) => request.url === '/panel/api/setting/update'));
    for (const [name, args] of [['manage_api_tokens', { action: 'delete' }], ['manage_api_tokens', { action: 'delete', id: 9 }], ['probe_node', {}]]) {
        const result = await call(name, args);
        assert.ok(result.error && !result.write, `${name}: ${result.text}`);
    }
});

test('subscription and balancer updates keep unmentioned fields', async () => {
    await call('save_outbound_subscription', { id: 4, remark: 'new' });
    assert.deepEqual(form(lastWrite()), {
        remark: 'new', url: 'https://s.example', updateInterval: '60', enabled: 'false', prepend: 'true'
    });
    await call('save_sub_balancer', { id: 6, strategy: 'leastPing' });
    const sent = new URLSearchParams(lastWrite().body);
    assert.deepEqual(sent.getAll('inboundIds'), ['1', '2']);
    assert.deepEqual([sent.get('remark'), sent.get('strategy'), sent.get('enabled'), sent.get('sortOrder')], ['b', 'leastPing', 'false', '2']);
    assert.doesNotMatch((await call('list_outbound_subscriptions')).text, /lastFetchedOutbounds/);
});

test('exports and backups go to a new file, not into the reply', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), '3xui-test-'));
    try {
        const file = path.join(folder, 'clients.json');
        const exported = await call('export_clients', { filePath: file });
        assert.ok(!exported.error, exported.text);
        assert.doesNotMatch(exported.text, /secret-/);
        assert.match(fs.readFileSync(file, 'utf8'), /secret-uuid/);
        assert.ok((await call('export_clients', { filePath: file })).error, 'must not overwrite');

        await call('import_clients', { filePath: file });
        assert.equal(lastWrite().url, '/panel/api/clients/import');
        assert.equal(JSON.parse(JSON.parse(lastWrite().body).data)[0].client.email, 'alice');

        const backup = path.join(folder, 'x-ui.db');
        assert.ok(!(await call('download_database_backup', { filePath: backup })).error);
        assert.equal(fs.readFileSync(backup, 'utf8'), 'SQLite format 3 stub');
        assert.ok((await call('export_clients', { filePath: 'relative.json' })).error);
    } finally {
        fs.rmSync(folder, { recursive: true, force: true });
    }
});

test('routing, device and update tools use the right routes', async () => {
    const actions = [
        ['test_route', { domain: 'a.example' }, 'POST', '/xray/routeTest'],
        ['set_balancer_override', { tag: 'b', target: '' }, 'POST', '/xray/balancerOverride'],
        ['manage_outbound_subscription', { id: 4, action: 'delete' }, 'POST', '/xray/outbound-subs/4/del'],
        ['delete_sub_balancer', { id: 6 }, 'POST', '/sub-balancers/6/del'],
        ['set_reality_watch', { inboundId: 3, auto: true, spares: [] }, 'POST', '/realityWatch/save/3'],
        ['check_reality_targets', { scan: 'a.example' }, 'POST', '/server/scanRealityTargets'],
        ['manage_client_devices', { email: 'a', action: 'clear_devices' }, 'DELETE', '/clients/hwids/a'],
        ['manage_client_devices', { email: 'a', action: 'block_device', deviceId: 1 }, 'POST', '/clients/hwids/a/1/block'],
        ['manage_wireguard_devices', { email: 'a', action: 'set_limit', limit: 2 }, 'PUT', '/clients/wireguardDevices/limit?email=a'],
        ['manage_wireguard_devices', { email: 'a', action: 'update', deviceId: 'd', name: 'n' }, 'PATCH', '/clients/wireguardDevices/d?email=a'],
        ['set_client_external_links', { email: 'a', externalLinks: [] }, 'POST', '/clients/a/externalLinks'],
        ['import_inbound', { inbound: { port: 1 } }, 'POST', '/inbounds/import'],
        ['update_panel', { action: 'install' }, 'POST', '/server/updatePanel']
    ];
    for (const [name, args, method, route] of actions) {
        const result = await call(name, args);
        assert.ok(!result.error, `${name}: ${result.text}`);
        assert.deepEqual([lastWrite().method, lastWrite().url], [method, `/panel/api${route}`], name);
    }
});
