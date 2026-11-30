'use client'

import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Button, Field, Input } from '@/components/ui'

/** Editable list of one-tap cooking instructions guests can add to a dish on the kiosk. */
export function QuickNotesEditor({ value, onChange, disabled }: { value: string[] | undefined; onChange: (v: string[]) => void; disabled?: boolean }) {
  const list = value ?? []
  const [text, setText] = useState('')
  const add = () => {
    const t = text.trim().slice(0, 40)
    if (!t || list.some((x) => x.toLowerCase() === t.toLowerCase()) || list.length >= 16) return
    onChange([...list, t])
    setText('')
  }
  return (
    <Field label="Instructions for the chef" hint="One-tap choices guests can add to any dish, e.g. less spicy, no onion. Guests can also type their own.">
      <div className="flex flex-wrap gap-2">
        {list.map((n) => (
          <span key={n} className="inline-flex items-center gap-1 rounded-full bg-surface-2 py-1 pl-3 pr-1 text-sm font-semibold">
            {n}
            <button type="button" disabled={disabled} onClick={() => onChange(list.filter((x) => x !== n))} className="grid size-6 place-items-center rounded-full hover:bg-surface" aria-label={`Remove ${n}`}><X className="size-3.5" /></button>
          </span>
        ))}
        {!list.length && <span className="text-sm text-muted">No quick instructions — guests can still type a note.</span>}
      </div>
      <div className="mt-2 flex gap-2">
        <Input value={text} disabled={disabled} maxLength={40} placeholder="Add an instruction, e.g. No coriander" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
        <Button type="button" variant="secondary" icon={<Plus className="size-4" />} disabled={disabled || !text.trim() || list.length >= 16} onClick={add}>Add</Button>
      </div>
    </Field>
  )
}
