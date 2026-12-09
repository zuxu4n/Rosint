// Arctic Shift usually answers in 1-2s and PullPush in 2-30s. A page renders
// from Arctic as soon as it answers, and `rest` resolves with PullPush merged
// in. When PullPush is already back, or Arctic failed, this waits for both so
// outage and keyword fallback handling see both archives, and `rest` is null.
export const PULLPUSH_NOT_YET = Object.freeze({ data: [], ok: false });

export async function arcticFirst(arcticRequest, pullpushRequest, merge) {
    let pullpushRes = null;
    const pullpush = pullpushRequest.then((res) => (pullpushRes = res));
    const arcticRes = await arcticRequest;
    if (pullpushRes || !arcticRes.ok) return { ...merge(arcticRes, await pullpush), rest: null };
    return { ...merge(arcticRes, PULLPUSH_NOT_YET), rest: pullpush.then((res) => merge(arcticRes, res)) };
}
