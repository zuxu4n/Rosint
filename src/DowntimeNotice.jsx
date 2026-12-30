import { useEffect, useRef } from "react";
import NotifySignup from "./NotifySignup.jsx";

const SPONSOR_URL = "https://everyinfra.com/en/reddit-api?ref=o2-rosint-w1-1230";

// Popup shown on every page load while the site is down. A native modal
// <dialog> handles the focus trap, Escape, and blocking the page behind it.
export default function DowntimeNotice() {
    const dialogRef = useRef(null);
    const closeRef = useRef(null);

    useEffect(() => {
        const dialog = dialogRef.current;
        // Otherwise the email field gets focus and phones open the keyboard.
        closeRef.current.autofocus = true;
        dialog.showModal();
        return () => dialog.close();
    }, []);

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby="downtime-title"
            aria-describedby="downtime-message"
            className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-lg border border-[#343536] bg-[#1a1a1b] p-4 text-center text-[#d7dadc] shadow-lg shadow-black/40 backdrop:bg-black/70 sm:p-6"
        >
            <h2 id="downtime-title" className="text-balance text-lg font-semibold text-white">Rosint is temporarily down</h2>
            <p id="downtime-message" className="mt-2 text-balance text-sm text-[#cccccc]">
                A recent Reddit update broke the archiving that Rosint relies on, so
                searches won&apos;t work for now. Hopefully it will be back in a couple of days.
            </p>
            <aside aria-label="Sponsored by EveryInfra" className="mt-3 rounded-md border border-[#343536] bg-[#0f0f10] px-3 py-3 sm:mt-4 sm:px-4">
                <p className="text-xs text-[#a8aaab]">Sponsored by EveryInfra</p>
                <p className="mt-1 text-balance text-sm text-[#d7dadc]">
                    For developers: you can still look up a Reddit user&apos;s public posts and comments.
                </p>
                <a
                    href={SPONSOR_URL}
                    target="_blank"
                    rel="sponsored noopener noreferrer"
                    className="mt-2.5 block rounded bg-[#d7dadc] px-3 py-2 text-sm font-medium text-[#1a1a1b] transition-colors hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0f0f10]"
                >
                    Try EveryInfra&apos;s Reddit API
                </a>
            </aside>
            <NotifySignup />
            <form method="dialog" className="mt-3 sm:mt-5">
                <button
                    ref={closeRef}
                    type="submit"
                    className="rounded border border-[#343536] px-5 py-2 text-sm font-medium text-[#d7dadc] transition-colors hover:border-[#818384] focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                    Got it
                </button>
            </form>
        </dialog>
    );
}
