// Always relative: "/api" is served by the Vite dev proxy locally and by
// functions/api/[[path]].js in production. Neither path puts the API key in
// the browser.
const API_URL = "/api"

export async function getProfile() {
    const res = await fetch(
        `${API_URL}/portfolio/profile`,
        {
            signal: AbortSignal.timeout(10000)
        }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const profile = await res.json();
    
    return profile.data
}
