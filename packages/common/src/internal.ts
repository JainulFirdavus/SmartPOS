import { env, type ServiceName } from './env'
import { HttpError } from './errors'

/** Calls another service directly (not through the gateway) with the shared internal key. */
export async function callService<T = any>(service: ServiceName, path: string, init: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? 8000)
  try {
    const res = await fetch(`${env.serviceUrl(service)}${path}`, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      headers: { 'x-internal-key': env.internalKey, ...(init.body !== undefined && { 'content-type': 'application/json' }) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    })
    const data = (await res.json().catch(() => null)) as any
    if (!res.ok) throw new HttpError(res.status, data?.error ?? `${service} request failed (${res.status})`, data?.code, data?.details)
    return data as T
  } catch (err) {
    if (err instanceof HttpError) throw err
    throw new HttpError(503, `The ${service} service is not reachable right now. Please try again.`, 'service_unavailable')
  } finally {
    clearTimeout(timer)
  }
}
