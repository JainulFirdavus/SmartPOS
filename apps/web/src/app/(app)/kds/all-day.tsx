'use client'

import { useMemo } from 'react'
import { Check, Flame, Layers, Play, Timer } from 'lucide-react'
import { kdsStation, type KdsSettings } from '@rp/common/features'
import { cx } from '@/lib/format'

export type KdsItem = { id: string; name: string; qty: number; modifiers: { name: string }[]; note: string | null; kdsDone: boolean; station: string; kdsStartedAt: string | null }
export type KdsTicket = { id: string; number: string; status: string; tableName: string | null; createdAt: string; acceptedAt: string | null; items: KdsItem[] }

/** Same dish = same station, name and options. Notes don't split a batch; they are listed so the cook sees them. */
export const dishKey = (i: Pick<KdsItem, 'station' | 'name' | 'modifiers'>) => `${i.station}|${i.name}|${i.modifiers.map((m) => m.name).sort().join('+')}`

type Group = {
  key: string; name: string; mods: string[]; station: string
  waiting: number; cooking: number; waitingIds: string[]; cookingIds: string[]
  orders: { number: string; qty: number; cooking: boolean }[]; notes: { number: string; note: string }[]
  oldest: number
}

const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  const m = Math.floor(s / 60)
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`
}

/**
 * "All day" totals: every dish still to cook across the open tickets, added up, so the kitchen can make
 * identical dishes in one batch. Start / Done act on all matching ticket items at once (oldest order first).
 */
export function AllDayPanel({ tickets, kds, now, selected, onSelect, onBatch }: {
  tickets: KdsTicket[]; kds: KdsSettings; now: number
  selected: string | null; onSelect: (key: string | null) => void
  onBatch: (ids: string[], action: 'start' | 'done') => void
}) {
  const groups = useMemo(() => {
    const map = new Map<string, Group>()
    for (const t of tickets) {
      const received = new Date(t.acceptedAt ?? t.createdAt).getTime()
      for (const i of t.items) {
        if (i.kdsDone || i.qty <= 0) continue
        const key = dishKey(i)
        const g = map.get(key) ?? { key, name: i.name, mods: i.modifiers.map((m) => m.name), station: i.station, waiting: 0, cooking: 0, waitingIds: [], cookingIds: [], orders: [], notes: [], oldest: received }
        const cooking = !!i.kdsStartedAt
        if (cooking) { g.cooking += i.qty; g.cookingIds.push(i.id) } else { g.waiting += i.qty; g.waitingIds.push(i.id) }
        g.orders.push({ number: t.number, qty: i.qty, cooking })
        if (i.note) g.notes.push({ number: t.number, note: i.note })
        g.oldest = Math.min(g.oldest, received)
        map.set(key, g)
      }
    }
    // Longest-waiting dish first.
    return [...map.values()].sort((a, b) => a.oldest - b.oldest)
  }, [tickets])

  const waiting = groups.reduce((n, g) => n + g.waiting, 0)
  const cooking = groups.reduce((n, g) => n + g.cooking, 0)
  const twoStep = kds.itemFlow === 'start_done'

  return (
    <aside className="flex min-h-0 w-[20%] min-w-[260px] max-w-[400px] shrink-0 flex-col border-l border-line bg-surface">
      <div className="border-b border-line px-4 py-3">
        <div className="flex items-center gap-2 font-display text-lg font-extrabold"><Layers className="size-5 text-primary" />All day</div>
        <div className="mt-1 flex gap-4 text-sm"><span><b className="text-lg">{waiting}</b> <span className="text-muted">to start</span></span><span><b className="text-lg text-primary">{cooking}</b> <span className="text-muted">cooking</span></span></div>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto p-2 scroll-thin">
        {groups.map((g) => {
          const st = kdsStation(kds, g.station)
          const total = g.waiting + g.cooking
          const on = selected === g.key
          const age = (now - g.oldest) / 1000
          return (
            <li key={g.key} className={cx('mb-2 rounded-2xl border-2 bg-surface-2/50 transition', on ? 'border-primary' : 'border-transparent')} style={{ borderLeftColor: st.color, borderLeftWidth: 6 }}>
              <button type="button" onClick={() => onSelect(on ? null : g.key)} className="w-full px-3 pt-2.5 text-left" aria-pressed={on}>
                <div className="flex items-start gap-2">
                  <span className="font-display text-3xl font-extrabold leading-none tabular">{total}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold leading-tight">{g.name}</span>
                    {g.mods.map((m) => <span key={m} className="block text-xs text-primary">+ {m}</span>)}
                  </span>
                  <span className={cx('flex items-center gap-0.5 text-xs font-bold tabular', age >= 1200 ? 'text-danger' : age >= 600 ? 'text-warning' : 'text-muted')}><Timer className="size-3.5" />{clock(age)}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1 text-[11px] font-bold">
                  {g.orders.map((o, n) => <span key={n} className={cx('rounded-md px-1.5 py-0.5', o.cooking ? 'bg-primary-soft text-primary' : 'bg-surface text-muted')}>#{o.number}{o.qty > 1 ? ` ×${o.qty}` : ''}</span>)}
                </div>
                {g.notes.map((n, k) => <div key={k} className="mt-1 text-xs font-bold text-warning">! #{n.number}: {n.note}</div>)}
              </button>
              <div className="flex gap-1.5 p-2">
                {twoStep && g.waiting > 0 && <button type="button" onClick={() => onBatch(g.waitingIds, 'start')} className="flex h-10 flex-1 items-center justify-center gap-1 rounded-xl bg-primary text-sm font-extrabold text-on-primary active:scale-[.98]"><Play className="size-4" />Start {g.waiting}</button>}
                {(twoStep ? g.cooking > 0 : total > 0) && <button type="button" onClick={() => onBatch(twoStep ? g.cookingIds : [...g.waitingIds, ...g.cookingIds], 'done')} className="flex h-10 flex-1 items-center justify-center gap-1 rounded-xl bg-success text-sm font-extrabold text-white active:scale-[.98]">{twoStep ? <Flame className="size-4" /> : <Check className="size-4" />}Done {twoStep ? g.cooking : total}</button>}
              </div>
            </li>
          )
        })}
        {!groups.length && <li className="px-3 py-10 text-center text-sm text-muted">Nothing left to cook.</li>}
      </ul>
      <p className="border-t border-line px-4 py-2 text-[11px] text-muted">Tap a dish to highlight it on the tickets.</p>
    </aside>
  )
}
