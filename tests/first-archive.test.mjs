import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstArchive, NOT_YET } from '../src/firstArchive.js';

function deferred() {
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    return { promise, resolve };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

// Merged IDs in order, plus which archives answered, mirroring fetchBoth.
const merge = (arctic, pullpush) => ({
    items: [...new Set([...arctic.data, ...pullpush.data])],
    sources: [arctic.ok && 'arctic', pullpush.ok && 'pullpush'].filter(Boolean),
});

test('renders Arctic results without waiting for PullPush, then merges them in', async () => {
    const pullpush = deferred();
    const first = await firstArchive(Promise.resolve({ ok: true, data: ['a', 'b'] }), pullpush.promise, merge);
    assert.deepEqual(first.items, ['a', 'b']);
    assert.deepEqual(first.sources, ['arctic']);
    assert.equal(first.waitingFor, 'PullPush');
    assert.ok(first.rest);
    pullpush.resolve({ ok: true, data: ['b', 'c'] });
    assert.deepEqual(await first.rest, { items: ['a', 'b', 'c'], sources: ['arctic', 'pullpush'] });
});

test('an empty Arctic page still returns early so the other tab is not held up', async () => {
    const pullpush = deferred();
    const first = await firstArchive(Promise.resolve({ ok: true, data: [] }), pullpush.promise, merge);
    assert.deepEqual(first.items, []);
    pullpush.resolve({ ok: true, data: ['p'] });
    assert.deepEqual((await first.rest).items, ['p']);
});

test('renders PullPush results without waiting for a slow Arctic, then merges them in', async () => {
    const arctic = deferred();
    const first = await firstArchive(arctic.promise, Promise.resolve({ ok: true, data: ['p'] }), merge);
    assert.deepEqual(first.items, ['p']);
    assert.deepEqual(first.sources, ['pullpush']);
    assert.equal(first.waitingFor, 'Arctic Shift');
    arctic.resolve({ ok: true, data: ['a'] });
    assert.deepEqual(await first.rest, { items: ['a', 'p'], sources: ['arctic', 'pullpush'] });
});

test('PullPush results stay on screen when Arctic fails after its retries', async () => {
    const arctic = deferred();
    const first = await firstArchive(arctic.promise, Promise.resolve({ ok: true, data: ['p'] }), merge);
    arctic.resolve({ ok: false, data: [] });
    assert.deepEqual(await first.rest, { items: ['p'], sources: ['pullpush'] });
});

test('merges in one step when both archives have already answered', async () => {
    const result = await firstArchive(
        Promise.resolve({ ok: true, data: ['a'] }), Promise.resolve({ ok: true, data: ['p'] }), merge);
    assert.deepEqual(result, { items: ['a', 'p'], sources: ['arctic', 'pullpush'], rest: null, waitingFor: null });
});

test('a failed Arctic request waits for PullPush', async () => {
    const pullpush = deferred();
    let settled = false;
    const pending = firstArchive(Promise.resolve({ ok: false, data: [] }), pullpush.promise, merge)
        .then((result) => { settled = true; return result; });
    await tick();
    assert.equal(settled, false);
    pullpush.resolve({ ok: true, data: ['p'] });
    assert.deepEqual(await pending, { items: ['p'], sources: ['pullpush'], rest: null, waitingFor: null });
});

test('a failed PullPush request waits for Arctic', async () => {
    const arctic = deferred();
    let settled = false;
    const pending = firstArchive(arctic.promise, Promise.resolve({ ok: false, data: [] }), merge)
        .then((result) => { settled = true; return result; });
    await tick();
    assert.equal(settled, false);
    arctic.resolve({ ok: true, data: ['a'] });
    assert.deepEqual(await pending, { items: ['a'], sources: ['arctic'], rest: null, waitingFor: null });
});

test('both archives failing resolves in one step with nothing to show', async () => {
    const result = await firstArchive(
        Promise.resolve({ ok: false, data: [] }), Promise.resolve({ ok: false, data: [] }), merge);
    assert.deepEqual(result, { items: [], sources: [], rest: null, waitingFor: null });
});

test('the early merge marks the other archive as not yet answered, not failed', () => {
    assert.deepEqual(NOT_YET, { data: [], ok: false, pending: true });
    assert.ok(Object.isFrozen(NOT_YET));
});
