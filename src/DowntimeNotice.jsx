import { useEffect, useRef } from "react";
import NotifySignup from "./NotifySignup.jsx";

// Popup shown on every page load while Arctic Shift is down. A native modal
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
            className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-lg border border-[#343536] bg-[#1a1a1b] p-6 text-center text-[#d7dadc] shadow-lg shadow-black/40 backdrop:bg-black/70"
        >
            <h2 id="downtime-title" className="text-balance text-lg font-semibold text-white">Rosint is running on one archive</h2>
            <p id="downtime-message" className="mt-2 text-balance text-sm text-[#cccccc]">
                A recent Reddit update took Arctic Shift, the main archive Rosint
                searches, offline. Searches still work through PullPush, but they are
                slower and recent posts and comments will be missing.
            </p>
            <NotifySignup />
            <form method="dialog" className="mt-5">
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
