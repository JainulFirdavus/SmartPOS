'use client'

import { useEffect, useRef } from 'react'
import { io, type Socket } from 'socket.io-client'

export type RealtimeEvent = { type: string; data: any; at: string }

/** Socket.io connects straight to the API gateway port (Next's dev server does not proxy websockets). */
export function connect(token?: string | null): Socket {
  const port = process.env.NEXT_PUBLIC_GATEWAY_PORT || '8080'
  const url = process.env.NEXT_PUBLIC_SOCKET_URL || `${window.location.protocol}//${window.location.hostname}:${port}`
  return io(url, { path: '/socket.io', transports: ['websocket', 'polling'], auth: { token: token ?? '' }, reconnectionDelayMax: 5000 })
}

/**
 * Subscribes to realtime events for the lifetime of the component.
 * `watch` lets guests follow an order (track) or a menu (menu slug).
 */
export function useRealtime(token: string | null | undefined, onEvent: (e: RealtimeEvent) => void, opts: { watch?: { track?: string; menu?: string; outlet?: string }; enabled?: boolean; onStatus?: (connected: boolean) => void } = {}) {
  const handler = useRef(onEvent)
  handler.current = onEvent
  const status = useRef(opts.onStatus)
  status.current = opts.onStatus
  const watchKey = JSON.stringify(opts.watch ?? {})
  useEffect(() => {
    if (opts.enabled === false) return
    const socket = connect(token)
    const watch = JSON.parse(watchKey)
    socket.on('connect', () => {
      if (Object.keys(watch).length) socket.emit('watch', watch)
      status.current?.(true)
    })
    socket.on('disconnect', () => status.current?.(false))
    socket.on('event', (e: RealtimeEvent) => handler.current(e))
    return () => {
      socket.disconnect()
    }
  }, [token, watchKey, opts.enabled])
}
