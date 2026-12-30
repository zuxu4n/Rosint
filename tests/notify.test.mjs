import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../worker/index.js';
import { KEEP_SECONDS } from '../worker/notify.js';

function setup({ allowed = true, stored = {}, kvError } = {}) {
    const puts = [], limitKeys = [];
    const env = {
        NOTIFY_LIMITER: { limit: async ({ key }) => { limitKeys.push(key); return { success: allowed }; } },
        NOTIFY_EMAILS: {
            get: async key => { if (kvError) throw kvError; return stored[key] ?? null; },
            put: async (key, value, options) => { puts.push([key, options]); stored[key] = value; },
        },
    };
    const send = (body, { method = 'POST', type = 'application/json' } = {}) => createHandler()(
        new Request('https://rosint.dev/api/notify', {
            method, headers: { 'Content-Type': type, 'CF-Connecting-IP': '203.0.113.7' },
            body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
        }), env);
    return { send, puts, limitKeys };
}

test('a signup is normalized, saved once, and set to expire', async () => {
    const { send, puts, limitKeys } = setup();
    const first = await send({ email: '  Person@Example.com ' });
    const repeat = await send({ email: 'person@example.com' });
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual([repeat.status, await repeat.json()], [200, await first.json()]);
    assert.deepEqual(puts, [['person@example.com', { expirationTtl: KEEP_SECONDS }]]);
    assert.deepEqual(limitKeys, ['203.0.113.7', '203.0.113.7']);
});

test('invalid signups are rejected without being saved', async () => {
    const { send, puts } = setup();
    for (const body of [{ email: 'nope' }, { email: 'a@b' }, { email: 'a b@example.com' }, { email: 'a@example.com\nb@example.com' },
        { email: ['a@example.com'] }, { email: 'é'.repeat(130) + '@example.com' }, {}, null, 'not json']) {
        assert.equal((await send(body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await send({ email: 'a@example.com' }, { type: 'text/plain' })).status, 400);
    assert.deepEqual(puts, []);
});

test('signups over the rate limit are refused and other methods are not served', async () => {
    const { send, puts } = setup({ allowed: false });
    assert.equal((await send({ email: 'a@example.com' })).status, 429);
    assert.equal((await send(null, { method: 'GET' })).status, 404);
    assert.deepEqual(puts, []);
});

test('a storage failure reports an error without logging the address', async t => {
    const log = t.mock.method(console, 'error', () => {});
    const { send } = setup({ kvError: new Error('KV failed for a@example.com') });
    assert.equal((await send({ email: 'a@example.com' })).status, 503);
    assert.deepEqual(log.mock.calls.map(call => call.arguments), [['notify_signup_failure', 'Error']]);
});
