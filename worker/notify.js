// Stores an address for the one "Rosint is back" email. Nothing is sent from
// here; docs/application-state.md covers reading the list.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The privacy section promises addresses are gone by then, so KV expires them.
export const KEEP_SECONDS = 90 * 24 * 60 * 60;

const reply = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function notifySignup(request, env) {
    try {
        const { success } = await env.NOTIFY_LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
        if (!success) return reply(429, { error: 'Too many attempts' });
        // Requiring JSON also stops other sites from posting here with a plain form.
        const isJson = request.headers.get('Content-Type')?.includes('application/json');
        const body = isJson ? await request.json().catch(() => null) : null;
        const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
        if (!EMAIL.test(email) || new TextEncoder().encode(email).length > 254) return reply(400, { error: 'Invalid email' });
        // The free plan allows 1,000 writes a day, so a repeat signup does not
        // spend one. The answer is the same either way, so it does not reveal
        // who is on the list.
        if (await env.NOTIFY_EMAILS.get(email) === null) {
            await env.NOTIFY_EMAILS.put(email, '1', { expirationTtl: KEEP_SECONDS });
        }
        return reply(200, { ok: true });
    } catch (error) {
        // Name only: a storage error message can contain the address.
        console.error('notify_signup_failure', error.name);
        return reply(503, { error: 'Signup unavailable' });
    }
}
