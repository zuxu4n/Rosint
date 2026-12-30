import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backoffDelayMs, fetchWithBackoff, isArcticTimeout, MAX_RETRIES } from '../src/postLookup.js';

const url = 'https://archive.example/api/posts/search';

// Replays the given responses in order (repeating the last) and records waits
// and onRetry calls instead of sleeping.
function setup(...responses) {
    const calls = [], waits = [], retries = [];
    const options = {
        fetcher: async () => {
            const next = responses[Math.min(calls.length, responses.length - 1)];
            calls.push(next);
            if (next instanceof Error) throw next;
            return new Response('{}', next);
        },
        wait: async ms => { waits.push(ms); },
        now: () => Date.parse('2026-10-05T00:00:00Z'),
        random: () => 0,
        onRetry: n => retries.push(n),
    };
    return { options, calls, waits, retries };
}

test('backoff doubles from 1.5s with up to 25% jitter', () => {
    assert.deepEqual([0, 1, 2].map(n => backoffDelayMs(n, () => 0)), [1500, 3000, 6000]);
    assert.deepEqual([0, 1, 2].map(n => backoffDelayMs(n, () => 1)), [1875, 3750, 7500]);
});

test('a 429 followed by success resolves to the ok response', async () => {
    const { options, calls, waits, retries } = setup({ status: 429 }, { status: 200 });
    const res = await fetchWithBackoff(url, options);
    assert.equal(res.status, 200);
    assert.equal(calls.length, 2);
    assert.deepEqual(waits, [1500]);
    assert.deepEqual(retries, [1]);
});

test('repeated 429s give up after three retries', async () => {
    const { options, calls, waits, retries } = setup({ status: 429 });
    assert.equal(await fetchWithBackoff(url, options), null);
    assert.equal(calls.length, MAX_RETRIES + 1);
    assert.deepEqual(waits, [1500, 3000, 6000]);
    assert.deepEqual(retries, [1, 2, 3]);
});

test('Retry-After is used when present and the backoff fills in when it is missing', async () => {
    const { options, waits } = setup(
        { status: 429, headers: { 'Retry-After': '4' } },
        { status: 503 },
        new TypeError('offline'),
        { status: 200 },
    );
    assert.equal((await fetchWithBackoff(url, options)).status, 200);
    assert.deepEqual(waits, [4000, 3000, 6000]);
});

test('a Retry-After over 60s fails at once', async () => {
    const { options, calls, waits } = setup({ status: 429, headers: { 'Retry-After': '61' } }, { status: 200 });
    assert.equal(await fetchWithBackoff(url, options), null);
    assert.equal(calls.length, 1);
    assert.deepEqual(waits, []);
});

test('422 is retried only when opted in and waits for the rate-limit reset', async () => {
    const first = setup({ status: 422, headers: { 'X-RateLimit-Reset': '5' } }, { status: 200 });
    assert.equal(await fetchWithBackoff(url, first.options), null);
    assert.equal(first.calls.length, 1);
    assert.deepEqual(first.waits, []);

    const retry = setup({ status: 422, headers: { 'X-RateLimit-Reset': '5' } }, { status: 200 });
    const res = await fetchWithBackoff(url, {
        ...retry.options,
        retryStatuses: [422],
        maxRetryAfterMs: 120000,
    });
    assert.equal(res.status, 200);
    assert.equal(retry.calls.length, 2);
    assert.deepEqual(retry.waits, [5000]);
});

test('a 404 fails at once without retrying', async () => {
    const { options, calls, waits, retries } = setup({ status: 404 }, { status: 200 });
    assert.equal(await fetchWithBackoff(url, options), null);
    assert.equal(calls.length, 1);
    assert.deepEqual(waits, []);
    assert.deepEqual(retries, []);
});

const arcticTimeoutBody = JSON.stringify({ data: null, error: 'Timeout. Maybe slow down a bit' });

test('an Arctic 422 timeout is retried with backoff; other 422s are not', async () => {
    const replies = [new Response(arcticTimeoutBody, { status: 422 }), new Response('{}', { status: 200 })];
    const { options, waits, retries } = setup();
    const timedOut = await fetchWithBackoff(url, { ...options, fetcher: async () => replies.shift() });
    assert.equal(timedOut.status, 200);
    assert.deepEqual(waits, [1500]);
    assert.deepEqual(retries, [1]);

    let calls = 0;
    const refused = async () => { calls++; return Response.json({ data: null, error: 'Not allowed' }, { status: 422 }); };
    assert.equal(await fetchWithBackoff(url, { ...setup().options, fetcher: refused }), null);
    assert.equal(calls, 1);
});

test('retryArcticTimeout: false fails an Arctic timeout at once', async () => {
    let calls = 0;
    const fetcher = async () => { calls++; return new Response(arcticTimeoutBody, { status: 422 }); };
    assert.equal(await fetchWithBackoff(url, { ...setup().options, fetcher, retryArcticTimeout: false }), null);
    assert.equal(calls, 1);
});

test('only a 422 with a timeout error counts as an Arctic timeout', async () => {
    assert.equal(await isArcticTimeout(new Response(arcticTimeoutBody, { status: 422 })), true);
    assert.equal(await isArcticTimeout(Response.json({ error: 'Not allowed' }, { status: 422 })), false);
    assert.equal(await isArcticTimeout(new Response('Timeout', { status: 422 })), false);
    assert.equal(await isArcticTimeout(new Response(arcticTimeoutBody, { status: 429 })), false);
    assert.equal(await isArcticTimeout(undefined), false);
});

test('retries: 0 makes a single attempt', async () => {
    const { options, calls, waits } = setup({ status: 429 }, { status: 200 });
    assert.equal(await fetchWithBackoff(url, { ...options, retries: 0 }), null);
    assert.equal(calls.length, 1);
    assert.deepEqual(waits, []);
});
