import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arcticFirst, PULLPUSH_NOT_YET } from '../src/arcticFirst.js';

function deferred() {
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    return { promise, resolve };
}

// Merged IDs in order, plus which archives answered, mirroring fetchBoth.
const merge = (arctic, pullpush) => ({
    items: [...new Set([...arctic.data, ...pullpush.data])],
    sources: [arctic.ok && 'arctic', pullpush.ok && 'pullpush'].filter(Boolean),
});

test('renders Arctic results without waiting for PullPush, then merges them in', async () => {
    const pullpush = deferred();
    const first = await arcticFirst(Promise.resolve({ ok: true, data: ['a', 'b'] }), pullpush.promise, merge);
    assert.deepEqual(first.items, ['a', 'b']);
    assert.deepEqual(first.sources, ['arctic']);
    assert.ok(first.rest);
    pullpush.resolve({ ok: true, data: ['b', 'c'] });
    assert.deepEqual(await first.rest, { items: ['a', 'b', 'c'], sources: ['arctic', 'pullpush'] });
});

test('an empty Arctic page still returns early so the other tab is not held up', async () => {
    const pullpush = deferred();
    const first = await arcticFirst(Promise.resolve({ ok: true, data: [] }), pullpush.promise, merge);
    assert.deepEqual(first.items, []);
    pullpush.resolve({ ok: true, data: ['p'] });
    assert.deepEqual((await first.rest).items, ['p']);
});

test('merges in one step when PullPush answers first', async () => {
    const arctic = deferred();
    const pending = arcticFirst(arctic.promise, Promise.resolve({ ok: true, data: ['p'] }), merge);
    await new Promise((r) => setTimeout(r, 0));
    arctic.resolve({ ok: true, data: ['a'] });
    assert.deepEqual(await pending, { items: ['a', 'p'], sources: ['arctic', 'pullpush'], rest: null });
});

test('a failed Arctic request waits for PullPush like before', async () => {
    const pullpush = deferred();
    let settled = false;
    const pending = arcticFirst(Promise.resolve({ ok: false, data: [] }), pullpush.promise, merge)
        .then((result) => { settled = true; return result; });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(settled, false);
    pullpush.resolve({ ok: true, data: ['p'] });
    assert.deepEqual(await pending, { items: ['p'], sources: ['pullpush'], rest: null });
});

test('the early merge treats PullPush as not yet answered', () => {
    assert.deepEqual(PULLPUSH_NOT_YET, { data: [], ok: false });
    assert.ok(Object.isFrozen(PULLPUSH_NOT_YET));
});
