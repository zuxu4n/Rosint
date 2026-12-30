import { useState } from "react";

const ERRORS = {
    400: "That doesn't look like a valid email address.",
    429: "Too many tries. Wait a minute and try again.",
};

// "Tell me when Rosint is back" form inside the downtime popup.
export default function NotifySignup() {
    const [email, setEmail] = useState("");
    const [status, setStatus] = useState("idle"); // idle | sending | done
    const [error, setError] = useState("");

    async function handleSubmit(e) {
        e.preventDefault();
        setStatus("sending");
        setError("");
        let code = 0;
        try {
            const response = await fetch("/api/notify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email }),
                signal: AbortSignal.timeout(15000),
            });
            code = response.status;
        } catch { /* offline or timed out: shown as the generic error */ }
        if (code === 200) { setStatus("done"); return; }
        setStatus("idle");
        setError(ERRORS[code] || "That didn't work. Please try again later.");
    }

    return (
        <div className="mt-3 border-t border-[#343536] pt-3 sm:mt-5 sm:pt-5">
            {status !== "done" && (
                <form onSubmit={handleSubmit}>
                    <label htmlFor="notify-email" className="text-sm font-medium text-white">Tell me when Rosint is back</label>
                    <div className="mt-2 flex gap-2">
                        <input
                            id="notify-email"
                            type="email"
                            autoComplete="email"
                            required
                            maxLength={254}
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@example.com"
                            aria-describedby="notify-privacy"
                            className="min-w-0 flex-1 rounded border border-[#343536] bg-[#0d0d0d] px-3 py-2 text-base text-white placeholder-[#818384] transition-colors focus:border-[#ff4500] focus:outline-none sm:text-sm"
                        />
                        <button
                            type="submit"
                            disabled={status === "sending"}
                            className="flex-shrink-0 rounded bg-[#ff4500] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#e03d00] focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
                        >
                            {status === "sending" ? "Sending…" : "Email me"}
                        </button>
                    </div>
                    <p id="notify-privacy" className="mt-2 text-xs text-[#818384]">
                        One email, then your address is deleted.{" "}
                        <a href="/changelog.html#privacy" target="_blank" rel="noopener noreferrer" className="underline hover:text-[#d7dadc]">Privacy</a>
                    </p>
                </form>
            )}
            {/* Always mounted, so screen readers announce the change. */}
            <p role="status" className={`text-balance text-sm ${error ? "mt-2 text-[#ff8a5c]" : "text-[#d7dadc]"}`}>
                {status === "done" ? "You're on the list. We'll email you once when Rosint is back." : error}
            </p>
        </div>
    );
}
