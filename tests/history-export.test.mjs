import assert from "node:assert/strict";
import { test } from "node:test";
import { exportHistory } from "../src/historyExport.js";

const post = (id, created_utc, extra) => ({ id, created_utc, ...extra });

function run(fetchPage, overrides = {}) {
    return exportHistory({
        sources: ["arctic", "pullpush"],
        pageSize: 2,
        fetchPage,
        checkAccess: async () => true,
        lookupPost: async () => null,
        signal: new AbortController().signal,
        onProgress: () => {},
        ...overrides,
    });
}

test("exports past the first page of each archive, merging duplicates and preserving timestamp ties", async () => {
    const posts = {
        arctic: [post("p1", 100, { title: "Photo", score: 5, subreddit: "pics" }), post("p2", 90), post("p3", 90), post("p4", 50)],
        pullpush: [post("p1", 100, { thumbnail: "https://img.example/photo.jpg", ups: 7, downs: 2 }), post("p5", 40)],
    };
    const result = await run(async (source, type, before = Infinity) => type === "posts"
        ? posts[source].filter((item) => item.created_utc < before).slice(0, 2)
        : []);

    assert.deepEqual(result.posts.map((item) => item.id), ["p1", "p2", "p3", "p4", "p5"]);
    assert.deepEqual(result.posts[0], {
        id: "p1", author: null, heading: "Photo", post_title: "Photo", subreddit: "pics",
        subreddit_name_prefixed: "r/pics", subreddit_url: "https://www.reddit.com/r/pics/",
        upvotes: 7, downvotes: 2, score: 5, post_link: "https://www.reddit.com/comments/p1/",
        thumbnail_url: "https://img.example/photo.jpg", created_utc: 100,
        created_at: "1970-01-01T00:01:40.000Z", created_date: "1970-01-01",
        created_time: "00:01:40 UTC", body: null,
    });
    assert.deepEqual(result.comments, []);
    assert.equal(result.partial, true); // a whole page at one second may have hidden more records
});

test("exports comment text and uses the parent post for shared thread fields", async () => {
    const result = await run(async (source, type, before = Infinity) => {
        if (source !== "arctic" || type !== "comments") return [];
        return [post("c1", 20, { link_id: "t3_p1", body: "A reply", score: -3, permalink: "/r/test/comments/p1/title/c1/" }),
            post("c2", 10, { link_id: "t3_p1" })].filter((item) => item.created_utc < before);
    }, {
        lookupPost: async (id) => {
            assert.equal(id, "p1");
            return { id, title: "The thread", subreddit: "test", permalink: "/r/test/comments/p1/title/",
                thumbnail: "self", preview: { images: [{ source: { url: "https://img.example/photo?a=1&amp;b=2" } }] } };
        },
    });
    assert.equal(result.partial, false);
    assert.deepEqual(result.comments[0], {
        id: "c1", author: null, heading: "The thread", post_title: "The thread", subreddit: "test",
        subreddit_name_prefixed: "r/test", subreddit_url: "https://www.reddit.com/r/test/",
        upvotes: null, downvotes: null, score: -3, post_link: "https://www.reddit.com/r/test/comments/p1/title/",
        thumbnail_url: "https://img.example/photo?a=1&b=2", created_utc: 20,
        created_at: "1970-01-01T00:00:20.000Z", created_date: "1970-01-01",
        created_time: "00:00:20 UTC", body: "A reply",
        comment_link: "https://www.reddit.com/r/test/comments/p1/title/c1/",
    });
    assert.equal(result.comments[1].comment_link, "https://www.reddit.com/comments/p1/_/c2/");
});

test("marks missing archive coverage and preserves records already fetched", async () => {
    const result = await run(async (source, type, before) => {
        if (source === "arctic" && type === "posts") return before === undefined ? [post("p1", 100)] : null;
        return [];
    });
    assert.equal(result.partial, true);
    assert.equal(result.posts[0].id, "p1");
    await assert.rejects(run(async () => null), /Could not fetch posts/);
});

test("does not query archives when access is denied or an export has been cancelled", async () => {
    const fetchPage = () => assert.fail("Must not fetch");
    await assert.rejects(run(fetchPage, { checkAccess: async () => false }), /No history is available/);
    await assert.rejects(run(fetchPage, { signal: AbortSignal.abort() }), { name: "AbortError" });
});
