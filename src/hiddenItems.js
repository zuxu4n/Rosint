// Single posts and comments can be hidden without restricting the whole account.
// The removal service publishes the SHA-256 of each hidden item's fullname (t3_
// for posts, t1_ for comments), so archive items are hashed here and matches are
// dropped before anything renders.
import { blocklist } from "./blocklist.js";

const PREFIXES = { posts: "t3_", comments: "t1_" };

async function itemHash(type, item) {
    const fullname = PREFIXES[type] + String(item?.id).toLowerCase();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fullname));
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Resolves to a function that removes hidden items from a list of archive posts
// or comments. While restrictions cannot be checked it removes everything.
export async function hiddenItemFilter(type, readHidden = blocklist.hiddenItems) {
    let hidden;
    try { hidden = await readHidden(); } catch { return async () => []; }
    return async (items) => {
        if (hidden.size === 0) return items;
        const hashes = await Promise.all(items.map((item) => itemHash(type, item)));
        return items.filter((_, i) => !hidden.has(hashes[i]));
    };
}

// Removes a page's hidden items. `count` and `bounds` still describe the whole
// page: counting only visible items would disable Next on a full page and make
// everything older unreachable.
export async function hidePageItems(page, filter) {
    const { items } = page;
    return {
        ...page,
        items: await filter(items),
        count: items.length,
        bounds: items.length > 0
            ? { firstUtc: items[0].created_utc, lastUtc: items[items.length - 1].created_utc }
            : null,
    };
}
