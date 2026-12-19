// Public search reads only config and hashes from the removal service: `hashes`
// for restricted accounts and `items` for individually hidden posts and comments.
// One successful blocklist response serves every check for a short window, so a
// search and its pagination cost one service request instead of one per fetch.
export const BLOCKLIST_REUSE_MS = 30000;

const NONE = { hashes: new Set(), items: new Set() };
const isHashList = list => Array.isArray(list) && list.every(value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value));

export function createBlocklistClient({ origin, fetcher = fetch, reuseMs = BLOCKLIST_REUSE_MS, now = Date.now }) {
    let configPromise, blocklistPromise, blocklistExpires = 0;
    const read = async path => {
        const response = await fetcher(`${origin.replace(/\/$/, '')}${path}`, {
            cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(10000)
        });
        if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error('Removal service unavailable');
        return response.json();
    };
    // Rejects while restrictions cannot be checked.
    const restrictions = async () => {
        if (!origin) return NONE; // Local search may run without a removal service.
        configPromise ||= read('/api/config').then(config => {
            if (typeof config.featuresEnabled !== 'boolean') throw new Error('Invalid configuration');
            return config;
        }).catch(error => { configPromise = undefined; throw error; });
        if (!(await configPromise).featuresEnabled) return NONE;
        if (!blocklistPromise || now() >= blocklistExpires) {
            // Concurrent checks share the request in flight; failures are never reused.
            // A service from before hidden items sends no items list, which hides nothing.
            const pending = read('/api/blocklist').then(({ hashes, items = [] }) => {
                if (!isHashList(hashes) || !isHashList(items)) throw new Error('Invalid blocklist');
                blocklistExpires = now() + reuseMs;
                return { hashes: new Set(hashes), items: new Set(items) };
            });
            blocklistPromise = pending;
            blocklistExpires = Infinity;
            pending.catch(() => { if (blocklistPromise === pending) blocklistPromise = undefined; });
        }
        return blocklistPromise;
    };
    return {
        async isBlocked(hash) {
            try { return (await restrictions()).hashes.has(hash); }
            catch { return true; } // Refuse archive requests while restrictions cannot be checked.
        },
        async hiddenItems() { return (await restrictions()).items; }
    };
}

export const blocklist = createBlocklistClient({
    origin: import.meta.env?.VITE_REMOVAL_SERVICE_ORIGIN || (import.meta.env?.DEV ? '' : 'https://removal.rosint.dev')
});
