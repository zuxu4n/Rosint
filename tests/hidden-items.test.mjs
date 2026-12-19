import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBlocklistClient } from '../src/blocklist.js';
import { hiddenItemFilter, hidePageItems } from '../src/hiddenItems.js';

const origin = 'https://removal.rosint.dev';
const sha256 = text => createHash('sha256').update(text).digest('hex');
const service = blocklist => async url => Response.json(url.endsWith('/config') ? { featuresEnabled: true } : blocklist);
const hiding = (...fullnames) => async () => new Set(fullnames.map(sha256));
const ids = items => items.map(item => item.id);

test('hidden items are matched by the hash of their fullname, separately for posts and comments', async () => {
    const items = [{ id: 'abc123' }, { id: 'def456' }, { id: 'ABC123' }];
    assert.deepEqual(ids(await (await hiddenItemFilter('posts', hiding('t3_abc123')))(items)), ['def456']);
    assert.deepEqual(ids(await (await hiddenItemFilter('comments', hiding('t1_def456')))(items)), ['abc123', 'ABC123']);
    // A post and a comment can share an ID; hiding one leaves the other.
    assert.deepEqual(ids(await (await hiddenItemFilter('comments', hiding('t3_abc123')))(items)), ids(items));
    assert.deepEqual(ids(await (await hiddenItemFilter('posts', hiding()))(items)), ids(items));
});

test('the filter removes everything while restrictions cannot be checked', async () => {
    const filter = await hiddenItemFilter('posts', async () => { throw new Error('Offline'); });
    assert.deepEqual(await filter([{ id: 'abc123' }]), []);
});

test('account and item checks share one blocklist response', async () => {
    let reads = 0;
    const client = createBlocklistClient({ origin, now: () => 0, fetcher: async url => {
        if (url.endsWith('/blocklist')) reads++;
        return service({ hashes: [sha256('someone')], items: [sha256('t3_abc123')] })(url);
    } });
    assert.equal(await client.isBlocked(sha256('someone')), true);
    assert.deepEqual([...await client.hiddenItems()], [sha256('t3_abc123')]);
    // An item hash never blocks an account.
    assert.equal(await client.isBlocked(sha256('t3_abc123')), false);
    assert.equal(reads, 1);
});

test('a service without an items list hides nothing, but a malformed list fails closed', async () => {
    const old = createBlocklistClient({ origin, fetcher: service({ hashes: [] }) });
    assert.equal((await old.hiddenItems()).size, 0);
    assert.equal(await old.isBlocked(sha256('someone')), false);
    for (const items of [null, 'abc', ['invalid'], [1]]) {
        const client = createBlocklistClient({ origin, fetcher: service({ hashes: [], items }) });
        assert.equal(await client.isBlocked(sha256('someone')), true);
        await assert.rejects(client.hiddenItems());
    }
});

test('nothing is hidden without a service or while its features are disabled', async () => {
    assert.equal((await createBlocklistClient({ origin: '' }).hiddenItems()).size, 0);
    const disabled = createBlocklistClient({ origin, fetcher: async () => Response.json({ featuresEnabled: false }) });
    assert.equal((await disabled.hiddenItems()).size, 0);
});

test('hiding items keeps the page count and time bounds that paging relies on', async () => {
    const items = [{ id: 'a', created_utc: 30 }, { id: 'b', created_utc: 20 }, { id: 'c', created_utc: 10 }];
    const page = { items, sources: ['Arctic Shift'], arcticDown: false };
    const bounds = { firstUtc: 30, lastUtc: 10 };
    const some = await hidePageItems(page, await hiddenItemFilter('posts', hiding('t3_a', 't3_c')));
    assert.deepEqual(some, { items: [items[1]], sources: ['Arctic Shift'], arcticDown: false, count: 3, bounds });
    const all = await hidePageItems(page, await hiddenItemFilter('posts', hiding('t3_a', 't3_b', 't3_c')));
    assert.deepEqual([all.items, all.count, all.bounds], [[], 3, bounds]);
    const empty = await hidePageItems({ ...page, items: [] }, await hiddenItemFilter('posts', hiding()));
    assert.deepEqual([empty.items, empty.count, empty.bounds], [[], 0, null]);
});
