// Arctic Shift usually answers in 1-2s and PullPush in 2-30s, and either can be
// down for days. A page renders from whichever archive answers first, and
// `rest` resolves with the other one merged in; `waitingFor` names that
// archive. A failed archive has nothing to render, so the page then waits for
// the other one. Once both have answered, `rest` and `waitingFor` are null.
export const NOT_YET = Object.freeze({ data: [], ok: false, pending: true });

export async function firstArchive(arcticRequest, pullpushRequest, merge) {
    let arcticRes = null;
    let pullpushRes = null;
    const arctic = arcticRequest.then((res) => (arcticRes = res));
    const pullpush = pullpushRequest.then((res) => (pullpushRes = res));
    await Promise.race([arctic, pullpush]);
    if (arcticRes && !arcticRes.ok) await pullpush;
    if (pullpushRes && !pullpushRes.ok) await arctic;
    if (arcticRes && pullpushRes) return { ...merge(arcticRes, pullpushRes), rest: null, waitingFor: null };
    if (arcticRes) {
        return {
            ...merge(arcticRes, NOT_YET),
            rest: pullpush.then((res) => merge(arcticRes, res)),
            waitingFor: "PullPush",
        };
    }
    return {
        ...merge(NOT_YET, pullpushRes),
        rest: arctic.then((res) => merge(res, pullpushRes)),
        waitingFor: "Arctic Shift",
    };
}
