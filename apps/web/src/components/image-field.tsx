'use client'

import { useRef, useState } from 'react'
import { ImagePlus, Loader2, Trash2 } from 'lucide-react'
import { uploadImage } from '@/lib/api'
import { useUI } from './ui'

/** Image picker that uploads to the catalog service and returns its URL. */
export function ImageField({ value, onChange, token, label = 'Photo', aspect = 'aspect-[4/3]' }: { value: string | null | undefined; onChange: (url: string | null) => void; token: string; label?: string; aspect?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const { toast } = useUI()
  async function pick(file: File | undefined) {
    if (!file) return
    setBusy(true)
    try {
      const r = await uploadImage(file, token)
      onChange(r.url)
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      <div className={`group relative grid ${aspect} w-full place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-line bg-surface-2`}>
        {value ? <img src={value} alt="" className="absolute inset-0 size-full object-cover" /> : <div className="text-center text-xs text-muted"><ImagePlus className="mx-auto mb-1 size-6" />JPG, PNG or WebP · up to 8 MB</div>}
        {busy && <div className="absolute inset-0 grid place-items-center bg-black/40 text-white"><Loader2 className="size-6 animate-spin" /></div>}
        <div className="absolute inset-x-2 bottom-2 flex justify-center gap-2 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
          <button type="button" onClick={() => input.current?.click()} className="rounded-xl bg-white/95 px-3 py-1.5 text-xs font-bold text-stone-800 shadow">{value ? 'Change' : 'Upload'}</button>
          {value && <button type="button" onClick={() => onChange(null)} className="rounded-xl bg-white/95 px-2 py-1.5 text-stone-800 shadow" aria-label="Remove image"><Trash2 className="size-3.5" /></button>}
        </div>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
      </div>
    </div>
  )
}
