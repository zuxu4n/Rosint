const REDDIT = "https://www.reddit.com";

function httpUrl(value, base) {
    if (typeof value !== "string" || !value.trim()) return null;
    try {
        const url = new URL(value.replace(/&amp;/g, "&"), base);
        return ["http:", "https:"].includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

function redditLink(permalink, fallback) {
    const link = httpUrl(permalink, REDDIT);
    if (link && /(^|\.)reddit\.com$/i.test(new URL(link).hostname)) return link;
    return fallback ? `${REDDIT}${fallback}` : null;
}

function thumbnail(post) {
    if (!post) return null;
    const media = Object.values(post.media_metadata ?? {})[0];
    const imageLink = /\.(?:jpe?g|png|gif|webp)(?:[?#]|$)/i.test(post.url) ? post.url : null;
    return httpUrl(post.thumbnail) ?? httpUrl(post.preview?.images?.[0]?.source?.url) ??
        httpUrl(media?.s?.u) ?? httpUrl(imageLink);
}

function threadId(comment) {
    const id = comment.link_id?.replace?.(/^t3_/, "");
    return id && /^[a-z0-9]+$/i.test(id) ? id : null;
}

function formatRecord(item, type, parentPost) {
    const isPost = type === "posts";
    const post = isPost ? item : parentPost;
    const postId = isPost ? item.id : threadId(item);
    const path = postId ? `/comments/${postId}/` : null;
    const postLink = redditLink(post?.permalink, path);
    const title = post?.title || item.link_title || null;
    const subreddit = item.subreddit ?? post?.subreddit ?? null;
    const created = new Date(Number(item.created_utc) * 1000);
    const record = {
        id: item.id,
        author: item.author ?? null,
        heading: title,
        post_title: title,
        subreddit,
        subreddit_name_prefixed: subreddit ? `r/${subreddit}` : null,
        subreddit_url: subreddit ? `${REDDIT}/r/${encodeURIComponent(subreddit)}/` : null,
        upvotes: Number.isFinite(item.ups) ? item.ups : null,
        downvotes: Number.isFinite(item.downs) ? item.downs : null,
        score: Number.isFinite(item.score) ? item.score : null,
        post_link: postLink,
        thumbnail_url: thumbnail(post) ?? httpUrl(item.link_thumbnail),
        created_utc: Number(item.created_utc),
        created_at: created.toISOString(),
        created_date: created.toISOString().slice(0, 10),
        created_time: created.toISOString().slice(11, 19) + " UTC",
    };
    return isPost
        ? { ...record, body: item.selftext ?? null }
        : { ...record, body: item.body ?? null, comment_link: redditLink(item.permalink, path && `${path}_/${item.id}/`) };
}

// Each archive has its own cursor: using the oldest result from both archives
// would skip records in whichever archive returned a denser page.
async function collectArchive(fetchPage, pageSize, signal) {
    const items = new Map();
    let before;
    let partial = false;
    while (true) {
        signal.throwIfAborted();
        const page = await fetchPage(before);
        if (!Array.isArray(page) || page.some((item) => {
            const timestamp = Number(item?.created_utc);
            return !item?.id || !Number.isSafeInteger(timestamp) || timestamp <= 0;
        })) {
            return { items, partial: true, available: items.size > 0 };
        }
        if (page.length === 0) return { items, partial, available: true };

        let oldest = Infinity;
        for (const item of page) {
            if (!items.has(item.id)) items.set(item.id, item);
            oldest = Math.min(oldest, Number(item.created_utc));
        }
        if (oldest >= before) return { items, partial: true, available: true };

        // Include the boundary second again if possible so entries sharing a
        // timestamp at the page boundary aren't silently skipped.
        if (before === undefined || oldest + 1 < before) {
            before = oldest + 1;
        } else {
            if (page.length >= pageSize) partial = true;
            before = oldest;
        }
    }
}

export async function exportHistory({ sources, pageSize, fetchPage, checkAccess, lookupPost, signal, onProgress }) {
    async function verifyAccess() {
        signal.throwIfAborted();
        if (!(await checkAccess())) throw new Error("No history is available to download.");
        signal.throwIfAborted();
    }

    const records = {};
    let partial = false;
    for (const type of ["posts", "comments"]) {
        onProgress(`Fetching ${type}…`);
        const archives = await Promise.all(sources.map((source) => collectArchive(async (before) => {
            await verifyAccess();
            return fetchPage(source, type, before, signal);
        }, pageSize, signal)));
        if (!archives.some((archive) => archive.available)) {
            throw new Error(`Could not fetch ${type} from either archive. Please try again.`);
        }
        partial ||= archives.some((archive) => archive.partial);

        // Preserve source order while filling omitted fields from other copies.
        const merged = new Map();
        for (const archive of archives) {
            for (const [id, item] of archive.items) {
                const existing = merged.get(id);
                if (!existing) {
                    merged.set(id, { ...item });
                    continue;
                }
                for (const [key, value] of Object.entries(item)) {
                    if (existing[key] == null || existing[key] === "") existing[key] = value;
                }
            }
        }
        records[type] = [...merged.values()].sort((a, b) => b.created_utc - a.created_utc);
    }

    const parents = new Map(records.posts.map((post) => [post.id, post]));
    const missing = [...new Set(records.comments.map(threadId).filter((id) => id && !parents.has(id)))];
    if (missing.length > 0) onProgress("Looking up comment threads…");
    for (let i = 0; i < missing.length; i += pageSize) {
        await verifyAccess();
        const ids = missing.slice(i, i + pageSize);
        const posts = await Promise.all(ids.map(lookupPost));
        ids.forEach((id, index) => parents.set(id, posts[index]));
    }
    await verifyAccess();
    return {
        posts: records.posts.map((item) => formatRecord(item, "posts")),
        comments: records.comments.map((item) => formatRecord(item, "comments", parents.get(threadId(item)))),
        partial,
    };
}

export function downloadJson(username, type, records) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(records, null, 2) + "\n"], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${username.replace(/[^a-z0-9_-]/gi, "_")}-${type}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
