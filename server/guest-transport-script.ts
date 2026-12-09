/** Loaded into the guest page alongside the renderer and covered by the same CSP hash. */
export const guestTransportScript = String.raw`
function createGuestUpdates(fetchUpdates = fetch) {
    let cursor = "";
    let failures = 0;
    let lastSuccess = Date.now();
    let active;
    async function read(immediate = false) {
        if (active) return { kind: "interrupted" };
        const request = { controller: new AbortController(), interrupted: false };
        active = request;
        const timeout = setTimeout(() => request.controller.abort(), 20000);
        try {
            const path = cursor && !immediate ? "/updates?wait=1&since=" + cursor : "/updates";
            const response = await fetchUpdates(path, { cache: "no-store", signal: request.controller.signal });
            if (request.interrupted) return { kind: "interrupted" };
            if (response.status === 403 || response.status === 410) return { kind: "ended", status: response.status };
            if (response.status === 204) {
                failures = 0;
                lastSuccess = Date.now();
                return { kind: "unchanged", delay: 75 };
            }
            if (response.status === 429) cursor = "";
            if (!response.ok) throw Error("Guest updates unavailable.");
            const data = await response.json();
            if (request.interrupted) return { kind: "interrupted" };
            cursor = typeof data.cursor === "string" && /^[a-f0-9]{64}$/.test(data.cursor) ? data.cursor : "";
            failures = 0;
            lastSuccess = Date.now();
            return { kind: "update", data, delay: cursor ? 75 : 5000 };
        } catch {
            if (request.interrupted) return { kind: "interrupted" };
            failures = Math.min(failures + 1, 4);
            const stale = Date.now() - lastSuccess >= 20000;
            if (stale) cursor = "";
            return { kind: "retry", delay: Math.min(5000, 750 * 2 ** (failures - 1)), stale };
        } finally {
            clearTimeout(timeout);
            if (active === request) active = undefined;
        }
    }
    return {
        read,
        interrupt() {
            if (!active) return;
            active.interrupted = true;
            active.controller.abort();
        },
    };
}
`;
