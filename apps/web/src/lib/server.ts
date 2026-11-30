/** Server components call the gateway directly. */
const GATEWAY = (process.env.GATEWAY_URL || `http://127.0.0.1:${process.env.GATEWAY_PORT || 8080}`).replace(/\/$/, '')

export async function serverApi<T>(path: string): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  try {
    const res = await fetch(`${GATEWAY}/api${path}`, { cache: 'no-store' })
    const data = await res.json().catch(() => null)
    if (!res.ok) return { ok: false, status: res.status, error: data?.error ?? 'Not available' }
    return { ok: true, data: data as T }
  } catch {
    return { ok: false, status: 503, error: 'The service is starting. Please refresh in a moment.' }
  }
}
