'use client'

import { useEffect, useState } from 'react'
import { ExternalLink, Save } from 'lucide-react'
import { Button, Card, CardHeader, Field, Input, PageHeader, Segmented, Select, Spinner, Textarea, Toggle, useUI } from '@/components/ui'
import { ImageField } from '@/components/image-field'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { useAdmin } from '../../session'

type R = Record<string, any>

/** MenuLister's appearance settings for the guest QR menu, with a live phone preview. */
export default function MenuDesign() {
  const { token, me } = useAdmin()
  const { toast } = useUI()
  const { data, reload } = useData<R>('/catalog/restaurant', token)
  const [f, setF] = useState<R | null>(null)
  const [busy, setBusy] = useState(false)
  const [previewKey, setPreviewKey] = useState(0)
  useEffect(() => { if (data) setF(data) }, [data])
  if (!f) return <Spinner />
  const set = (k: string, v: unknown) => setF((x) => ({ ...x!, [k]: v }))
  const save = async () => {
    setBusy(true)
    try {
      const keys = ['name', 'description', 'logoUrl', 'coverImageUrl', 'coverImageEnabled', 'menuHeaderImageUrl', 'menuHeaderImageEnabled', 'menuBackgroundUrl', 'menuBackgroundImageEnabled', 'menuBackgroundOpacity', 'dishLayout', 'dishGridColumns', 'categoryPosition', 'categoryStyle', 'categoryImages', 'menuFontSize', 'dishImageSize', 'featuredCardStyle', 'featuredCardSize', 'menuTheme', 'accentColor', 'currency', 'published', 'kioskHeadline', 'kioskImageUrl']
      const body = Object.fromEntries(keys.map((k) => [k, f[k]]))
      body.menuBackgroundOpacity = Number(body.menuBackgroundOpacity)
      body.dishGridColumns = Number(body.dishGridColumns)
      await api('/catalog/restaurant', { method: 'PUT', body, token })
      toast('Menu design saved — guests see it now')
      await reload()
      setPreviewKey((k) => k + 1)
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const url = `/menu/${me.merchant.slug}`
  return (
    <>
      <PageHeader title="QR menu design" subtitle="How your digital menu looks on guests’ phones. Same menu as the POS — only the look changes here."
        actions={<><a href={url} target="_blank" rel="noreferrer"><Button variant="secondary" icon={<ExternalLink className="size-4" />}>Open menu</Button></a><Button loading={busy} icon={<Save className="size-4" />} onClick={save}>Save design</Button></>} />
      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader title="Restaurant" />
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Name on the menu"><Input value={f.name ?? ''} onChange={(e) => set('name', e.target.value)} /></Field>
              <Field label="Brand colour"><div className="flex gap-2"><input type="color" value={f.accentColor} onChange={(e) => set('accentColor', e.target.value)} className="h-11 w-14 cursor-pointer rounded-xl border border-line bg-surface p-1" /><Input value={f.accentColor} onChange={(e) => set('accentColor', e.target.value)} /></div></Field>
              <Field label="Welcome text" className="md:col-span-2"><Textarea value={f.description ?? ''} maxLength={500} onChange={(e) => set('description', e.target.value)} /></Field>
              <Field label="Currency"><Select value={f.currency} onChange={(e) => set('currency', e.target.value)}>{['MYR', 'SGD', 'IDR', 'THB', 'INR', 'USD', 'AED'].map((c) => <option key={c}>{c}</option>)}</Select></Field>
              <div className="flex items-end"><Toggle checked={f.published} onChange={(v) => set('published', v)} label="Menu is public" description="Turn off to hide the QR menu" /></div>
            </div>
          </Card>
          <Card>
            <CardHeader title="Images" />
            <div className="grid gap-4 md:grid-cols-3">
              <ImageField token={token} label="Logo" aspect="aspect-square" value={f.logoUrl} onChange={(u) => set('logoUrl', u)} />
              <div className="grid gap-2"><ImageField token={token} label="Cover photo" value={f.coverImageUrl} onChange={(u) => set('coverImageUrl', u)} /><Toggle checked={f.coverImageEnabled} onChange={(v) => set('coverImageEnabled', v)} label="Show cover" /></div>
              <div className="grid gap-2"><ImageField token={token} label="Page background" value={f.menuBackgroundUrl} onChange={(u) => set('menuBackgroundUrl', u)} /><Toggle checked={f.menuBackgroundImageEnabled} onChange={(v) => set('menuBackgroundImageEnabled', v)} label="Show background" /></div>
            </div>
            <Field label={`Background strength · ${Math.round(Number(f.menuBackgroundOpacity) * 100)}%`} className="mt-4"><input type="range" min={0} max={0.6} step={0.02} value={f.menuBackgroundOpacity} onChange={(e) => set('menuBackgroundOpacity', Number(e.target.value))} className="accent-[var(--primary)]" /></Field>
          </Card>
          <Card>
            <CardHeader title="Layout & style" />
            <div className="grid gap-5 md:grid-cols-2">
              <Field label="Theme"><Segmented value={f.menuTheme} onChange={(v) => set('menuTheme', v)} options={[{ value: 'CLASSIC', label: 'Classic light' }, { value: 'AURORA', label: 'Aurora dark' }]} /></Field>
              <Field label="Dish layout"><Segmented value={f.dishLayout} onChange={(v) => set('dishLayout', v)} options={[{ value: 'LIST', label: 'List' }, { value: 'GRID', label: 'Grid' }, { value: 'COMPACT', label: 'Compact' }]} /></Field>
              {f.dishLayout === 'GRID' && <Field label="Grid columns"><Segmented value={String(f.dishGridColumns)} onChange={(v) => set('dishGridColumns', Number(v))} options={[{ value: '2', label: '2' }, { value: '3', label: '3' }]} /></Field>}
              <Field label="Categories bar"><Segmented value={f.categoryPosition} onChange={(v) => set('categoryPosition', v)} options={[{ value: 'TOP', label: 'Top' }, { value: 'BOTTOM', label: 'Bottom dock' }, { value: 'SIDE', label: 'Sidebar' }]} /></Field>
              <Field label="Category style"><Segmented value={f.categoryStyle} onChange={(v) => set('categoryStyle', v)} options={[{ value: 'PILL', label: 'Pills' }, { value: 'CIRCLE', label: 'Circles' }]} /></Field>
              <Field label="Text size"><Segmented value={f.menuFontSize} onChange={(v) => set('menuFontSize', v)} options={[{ value: 'SMALL', label: 'S' }, { value: 'MEDIUM', label: 'M' }, { value: 'LARGE', label: 'L' }]} /></Field>
              <Field label="Dish photo size"><Segmented value={f.dishImageSize} onChange={(v) => set('dishImageSize', v)} options={[{ value: 'SMALL', label: 'S' }, { value: 'MEDIUM', label: 'M' }, { value: 'LARGE', label: 'L' }]} /></Field>
              <Field label="“Popular” cards"><Segmented value={f.featuredCardStyle} onChange={(v) => set('featuredCardStyle', v)} options={[{ value: 'CARD', label: 'Card' }, { value: 'OVERLAY', label: 'Overlay' }, { value: 'ROUND', label: 'Round' }]} /></Field>
              <div className="flex items-end"><Toggle checked={f.categoryImages} onChange={(v) => set('categoryImages', v)} label="Category icons" /></div>
            </div>
          </Card>
          <Card>
            <CardHeader title="Kiosk welcome screen" />
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Headline"><Input value={f.kioskHeadline ?? ''} onChange={(e) => set('kioskHeadline', e.target.value)} /></Field>
              <ImageField token={token} label="Attract-screen photo" value={f.kioskImageUrl} onChange={(u) => set('kioskImageUrl', u)} />
            </div>
          </Card>
        </div>
        <div className="xl:sticky xl:top-6 xl:h-fit">
          <div className="mx-auto w-[360px] rounded-[44px] border-[10px] border-stone-900 bg-stone-900 shadow-2xl">
            <iframe key={previewKey} src={url} title="Menu preview" className="h-[720px] w-full rounded-[34px] bg-white" />
          </div>
          <p className="mt-3 text-center text-xs text-muted">Live preview · refreshes after you save</p>
        </div>
      </div>
    </>
  )
}
