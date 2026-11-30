'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Copy, Download, ExternalLink, Monitor, Palette, Printer, RefreshCw, Smartphone, Tablet } from 'lucide-react'
import { Badge, Button, Card, CardHeader, Input, PageHeader, Segmented, Spinner, Toggle, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { cx } from '@/lib/format'
import { useAdmin } from '../../session'

type Device = 'phone' | 'tablet' | 'desktop'
const FRAME: Record<Device, string> = {
  phone: 'w-[360px] rounded-[44px] border-[10px]',
  tablet: 'w-[620px] max-w-full rounded-[32px] border-[12px]',
  desktop: 'w-full rounded-2xl border-[6px]',
}

/** The guest QR menu (read-only digital menu) as guests see it, with its link and a printable QR code. */
export default function QrMenuPage() {
  const { token, me, has } = useAdmin()
  const { toast } = useUI()
  const { data: restaurant, reload } = useData<Record<string, any>>('/catalog/restaurant', token)
  const [origin, setOrigin] = useState('')
  const [device, setDevice] = useState<Device>('phone')
  const [frameKey, setFrameKey] = useState(0)
  const [busy, setBusy] = useState(false)
  useEffect(() => setOrigin(window.location.origin), [])

  const path = `/menu/${me.merchant.slug}`
  const url = `${origin}${path}`
  const isLocal = /localhost|127\.0\.0\.1/.test(origin)
  const live = !!restaurant?.published && has('qr_menu_view')
  const file = `${me.merchant.slug}-menu-qr`

  const setPublished = async (published: boolean) => {
    setBusy(true)
    try {
      await api('/catalog/restaurant', { method: 'PUT', body: { published }, token })
      await reload()
      setFrameKey((k) => k + 1)
      toast(published ? 'QR menu is public' : 'QR menu hidden from guests')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast('Link copied') } catch { toast('Copy failed — select the link and copy it', 'error') }
  }

  return (
    <>
      <PageHeader title="QR menu" subtitle="Your digital menu exactly as guests see it after scanning. Print the QR code for counters, windows and flyers — table QR codes are under Tables & QR codes."
        actions={<>
          <Link href="/admin/menu/design"><Button variant="secondary" icon={<Palette className="size-4" />}>Edit design</Button></Link>
          <a href={path} target="_blank" rel="noreferrer"><Button icon={<ExternalLink className="size-4" />}>Open menu</Button></a>
        </>} />
      <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader title="Status" action={restaurant ? <Badge tone={live ? 'success' : 'danger'} dot>{live ? 'Live' : 'Hidden'}</Badge> : undefined} />
            {!restaurant ? <Spinner /> : <div className="grid gap-4">
              <Toggle checked={!!restaurant.published} disabled={busy} onChange={(v) => void setPublished(v)} label="Menu is public" description="Turn off to hide the menu from guests (the QR code stays the same)" />
              {!has('qr_menu_view') && <p className="rounded-xl bg-danger-soft px-3 py-2 text-sm font-medium text-danger">Your plan does not include the QR menu right now. <Link href="/admin/billing" className="underline">Check your plan</Link></p>}
              <div>
                <div className="mb-1.5 text-sm font-semibold">Menu link</div>
                <div className="flex gap-2"><Input readOnly value={url} onFocus={(e) => e.target.select()} /><Button variant="secondary" icon={<Copy className="size-4" />} onClick={() => void copy()}>Copy</Button></div>
              </div>
            </div>}
          </Card>
          <Card>
            <CardHeader title="QR code" subtitle="Opens the menu above. Guests can browse; ordering from the table uses the table QR codes." />
            <div id="menu-qr" className="mx-auto w-fit rounded-2xl bg-white p-4">{origin ? <QRCodeSVG value={url} size={220} includeMargin /> : <div className="size-[220px]" />}</div>
            <div className="mt-2 text-center font-display text-lg font-extrabold">{restaurant?.name ?? me.merchant.name}</div>
            <div className="text-center text-xs text-muted">Scan to see our menu</div>
            {isLocal && <p className="mt-3 rounded-xl bg-warning-soft px-3 py-2 text-xs font-medium text-warning">This address is “localhost”, so phones can’t open it. Open the admin from your computer’s network address (or your live domain) before printing.</p>}
            <div className="mt-4 grid grid-cols-3 gap-2">
              <Button size="sm" variant="secondary" icon={<Download className="size-4" />} onClick={() => void downloadPng(file)}>PNG</Button>
              <Button size="sm" variant="secondary" icon={<Download className="size-4" />} onClick={() => downloadSvg(file)}>SVG</Button>
              <Button size="sm" variant="secondary" icon={<Printer className="size-4" />} onClick={() => printQr(restaurant?.name ?? me.merchant.name)}>Print</Button>
            </div>
          </Card>
        </div>

        <Card>
          <CardHeader title="Live preview" subtitle={live ? 'This is the real menu — changes to dishes, prices and design show here.' : 'Guests currently see “Menu unavailable”. Turn the menu on to publish it.'}
            action={<div className="flex items-center gap-2">
              <Segmented size="sm" value={device} onChange={setDevice} options={[{ value: 'phone', label: <Smartphone className="size-4" aria-label="Phone" /> }, { value: 'tablet', label: <Tablet className="size-4" aria-label="Tablet" /> }, { value: 'desktop', label: <Monitor className="size-4" aria-label="Desktop" /> }]} />
              <Button size="sm" variant="ghost" icon={<RefreshCw className="size-4" />} onClick={() => setFrameKey((k) => k + 1)}>Reload</Button>
            </div>} />
          <div className="flex justify-center rounded-2xl bg-surface-2 p-4 sm:p-6">
            <div className={cx('overflow-hidden border-stone-900 bg-stone-900 shadow-2xl', FRAME[device])}>
              <iframe key={frameKey} src={path} title="QR menu preview" className={cx('block w-full bg-white', device === 'desktop' ? 'h-[760px]' : device === 'tablet' ? 'h-[820px]' : 'h-[720px]', device === 'phone' ? 'rounded-[34px]' : device === 'tablet' ? 'rounded-[20px]' : 'rounded-xl')} />
            </div>
          </div>
        </Card>
      </div>
    </>
  )
}

const qrSvg = () => document.querySelector('#menu-qr svg') as SVGSVGElement | null

function save(href: string, name: string) {
  Object.assign(document.createElement('a'), { href, download: name }).click()
}

function downloadSvg(name: string) {
  const svg = qrSvg()
  if (!svg) return
  save(URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' })), `${name}.svg`)
}

/** Renders the QR at 1024 px so it stays sharp when printed large. */
async function downloadPng(name: string) {
  const svg = qrSvg()
  if (!svg) return
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`
  await img.decode()
  const canvas = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 })
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(img, 0, 0, 1024, 1024)
  save(canvas.toDataURL('image/png'), `${name}.png`)
}

function printQr(title: string) {
  const svg = qrSvg()
  if (!svg) return
  const w = window.open('', '_blank', 'width=480,height=640')
  if (!w) return
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
  w.document.write(`<!doctype html><title>${esc(title)} menu QR</title><style>body{font-family:system-ui,sans-serif;text-align:center;padding:24px}svg{width:80mm;height:80mm}h1{margin:12px 0 4px;font-size:22px}p{margin:0;color:#555}</style>${new XMLSerializer().serializeToString(svg)}<h1>${esc(title)}</h1><p>Scan to see our menu</p><script>onload=()=>{print();setTimeout(close,300)}</script>`)
  w.document.close()
}
