'use client'

import { useEffect, useState } from 'react'
import { Bluetooth, Printer, Save, Usb } from 'lucide-react'
import { Button, Card, CardHeader, Field, Input, PageHeader, Segmented, Select, Spinner, Tabs, Textarea, Toggle, useUI } from '@/components/ui'
import { AppearanceEditor } from '@/components/appearance-editor'
import { ImageField } from '@/components/image-field'
import { DEFAULT_APPEARANCE, type Appearance } from '@/components/theme'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { bluetoothSupported, connectBluetooth, connectUsb, printTest, usbSupported } from '@/lib/printing'
import { useAdmin } from '../session'
import { CHANNEL_LABELS, KDS_DEFAULTS, ORDER_TYPE_LABELS, kdsColor, textOn, type Channel, type KdsSettings, type OrderType } from '@rp/common/features'

type S = Record<string, any>
type Tab = 'business' | 'appearance' | 'tax' | 'printer' | 'pos' | 'kds' | 'channels' | 'email'

/** Classic POS colour presets (from the original POS app's seller themes). */
const POS_PRESETS: [string, string, string][] = [['service', '#0f1115', '#f97316'], ['midnight', '#0b1020', '#6366f1'], ['forest', '#08130f', '#10b981'], ['ember', '#160c0a', '#ef4444'], ['pearl', '#f4f4f5', '#f97316'], ['sky', '#eff6ff', '#0284c7'], ['sunrise', '#fffbeb', '#f59e0b']]

export default function SettingsPage() {
  const { token, me, refresh, has, previewAppearance } = useAdmin()
  const { toast } = useUI()
  const { data } = useData<S>('/orders/settings', token)
  const { data: mail, reload: reloadMail } = useData<S>('/print/mail', token)
  const { data: restaurant } = useData<S>('/catalog/restaurant', token)
  const [logo, setLogo] = useState<string | null>(null)
  useEffect(() => { if (restaurant) setLogo(restaurant.logoUrl ?? null) }, [restaurant])
  useEffect(() => () => previewAppearance(null), [previewAppearance])
  const [s, setS] = useState<S | null>(null)
  const [m, setM] = useState<S>({})
  const [biz, setBiz] = useState<S>({})
  const [tab, setTab] = useState<Tab>('business')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (data) setS(data) }, [data])
  useEffect(() => { if (mail) setM({ ...mail, recipientsText: (mail.recipients ?? []).join(', ') }) }, [mail])
  useEffect(() => setBiz({ name: me.merchant.name, legalName: me.merchant.legalName ?? '', registrationNo: me.merchant.registrationNo ?? '', email: me.merchant.email ?? '', phone: me.merchant.phone ?? '', address: me.merchant.address ?? '', timezone: me.merchant.timezone }), [me.merchant])
  if (!s) return <Spinner />
  const set = (k: string, v: unknown) => setS((x) => ({ ...x!, [k]: v }))
  const setIn = (k: string, sub: string, v: unknown) => setS((x) => ({ ...x!, [k]: { ...x![k], [sub]: v } }))

  const save = async () => {
    setBusy(true)
    try {
      if (tab === 'email') {
        await api('/print/mail', { method: 'PUT', body: { enabled: !!m.enabled, sendTime: m.sendTime ?? '22:00', recipients: String(m.recipientsText ?? '').split(/[,\s]+/).filter(Boolean) }, token })
        await reloadMail()
      } else if (tab === 'business') {
        await api('/identity/merchant', { method: 'PUT', body: { ...biz, email: biz.email || null }, token })
        await api('/orders/settings', { method: 'PUT', body: { storeName: s.storeName, address: s.address, phone: s.phone, timezone: biz.timezone, currency: s.currency }, token })
        if (restaurant && logo !== (restaurant.logoUrl ?? null)) await api('/catalog/restaurant', { method: 'PUT', body: { logoUrl: logo }, token })
        await refresh()
      } else {
        const { storeName, address, phone, currency, timezone, ...rest } = s
        void storeName; void address; void phone; void currency; void timezone
        const body = { ...rest, taxRate: Number(s.taxRate), serviceChargeRate: Number(s.serviceChargeRate), printer: { ...s.printer, port: Number(s.printer.port), kitchenPort: Number(s.printer.kitchenPort), width: Number(s.printer.width), drawerPin: Number(s.printer.drawerPin) }, loyalty: { ...s.loyalty, pointsPerCurrency: Number(s.loyalty.pointsPerCurrency), redeemValue: Number(s.loyalty.redeemValue) } }
        setS(await api('/orders/settings', { method: 'PUT', body, token }))
      }
      toast('Settings saved')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const testNetwork = async (target: 'receipt' | 'kitchen') => {
    try {
      await api('/print/test', { body: { target, host: target === 'kitchen' ? s.printer.kitchenHost : s.printer.host, port: Number(target === 'kitchen' ? s.printer.kitchenPort : s.printer.port), width: Number(s.printer.width) }, token })
      toast('Test page sent')
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  return (
    <>
      <PageHeader title="Settings" subtitle="Applies to every POS, kiosk and display of this restaurant." actions={<Button loading={busy} icon={<Save className="size-4" />} onClick={save}>Save changes</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'business', label: 'Business' }, { value: 'appearance', label: 'Appearance' }, { value: 'tax', label: 'Tax & payments' }, { value: 'printer', label: 'Receipts & printers' }, { value: 'pos', label: 'POS screen' }, { value: 'kds', label: 'Kitchen display' }, { value: 'channels', label: 'QR & kiosk' }, { value: 'email', label: 'Daily report email' }]} />

      {tab === 'business' && <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Company" subtitle="Your account details with us" />
          <div className="grid gap-4">
            <Field label="Business name"><Input value={biz.name} onChange={(e) => setBiz({ ...biz, name: e.target.value })} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Registered company name"><Input value={biz.legalName} onChange={(e) => setBiz({ ...biz, legalName: e.target.value })} /></Field>
              <Field label="Registration no. (SSM)"><Input value={biz.registrationNo} onChange={(e) => setBiz({ ...biz, registrationNo: e.target.value })} /></Field>
              <Field label="Email"><Input type="email" value={biz.email} onChange={(e) => setBiz({ ...biz, email: e.target.value })} /></Field>
              <Field label="Time zone"><Select value={biz.timezone} onChange={(e) => setBiz({ ...biz, timezone: e.target.value })}>{['Asia/Kuala_Lumpur', 'Asia/Singapore', 'Asia/Jakarta', 'Asia/Bangkok', 'Asia/Kolkata', 'Asia/Dubai', 'Europe/London'].map((t) => <option key={t}>{t}</option>)}</Select></Field>
            </div>
          </div>
        </Card>
        <Card><CardHeader title="On receipts" subtitle="Printed at the top of every receipt" />
          <div className="grid gap-4">
            <div className="grid grid-cols-[120px_1fr] gap-4">
              <ImageField token={token} label="Store logo" aspect="aspect-square" value={logo} onChange={setLogo} />
              <div className="grid content-start gap-4">
                <Field label="Store name"><Input value={s.storeName} onChange={(e) => set('storeName', e.target.value)} /></Field>
                <p className="text-xs text-muted">The logo shows on the POS, kiosk, customer display and QR menu.</p>
              </div>
            </div>
            <Field label="Address"><Textarea value={s.address} onChange={(e) => set('address', e.target.value)} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Phone"><Input value={s.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
              <Field label="Currency"><Select value={s.currency} onChange={(e) => set('currency', e.target.value)}>{['MYR', 'SGD', 'IDR', 'THB', 'INR', 'USD', 'AED'].map((c) => <option key={c}>{c}</option>)}</Select></Field>
            </div>
          </div>
        </Card>
      </div>}


      {tab === 'appearance' && (() => {
        const look = { admin: { ...DEFAULT_APPEARANCE.admin, ...s.appearance?.admin }, pos: { ...DEFAULT_APPEARANCE.pos, ...s.appearance?.pos } }
        const setLook = (which: 'admin' | 'pos', a: Appearance) => {
          set('appearance', { ...look, [which]: a })
          if (which === 'admin') previewAppearance(a)
        }
        return <div className="grid gap-6">
          <Card><CardHeader title="Admin dashboard" subtitle="How this admin portal looks for owners and managers. You see changes immediately; press Save to keep them. Each person can still flip light/dark for themselves from the sidebar." />
            <AppearanceEditor portal="admin" value={look.admin} onChange={(a) => setLook('admin', a)} />
          </Card>
          <Card><CardHeader title="POS (seller screen)" subtitle="Applied live on every POS and mobile POS of this restaurant." />
            <AppearanceEditor portal="pos" value={look.pos} onChange={(a) => setLook('pos', a)} extra={look.pos.style === 'classic' && (
              <div>
                <div className="mb-2 text-sm font-semibold">Classic colour preset</div>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">{POS_PRESETS.map(([k, bg, ac]) => (
                  <button key={k} type="button" onClick={() => set('posTheme', k)} className={`rounded-2xl border-2 p-2 text-left text-xs font-bold capitalize ${s.posTheme === k ? 'border-primary' : 'border-line'}`}><span className="mb-1.5 flex h-10 items-end rounded-xl p-1.5" style={{ background: bg }}><span className="h-3 w-8 rounded-full" style={{ background: ac }} /></span>{k}</button>
                ))}</div>
                <p className="mt-2 text-xs text-muted">Classic POS uses these presets. Choose Aurora above for light/dark mode and your own accent colour.</p>
              </div>
            )} />
          </Card>
        </div>
      })()}
      {tab === 'tax' && <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Tax & service charge" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tax name"><Input value={s.taxLabel} onChange={(e) => set('taxLabel', e.target.value)} /></Field>
            <Field label="Tax rate %"><Input type="number" step="0.01" value={s.taxRate} onChange={(e) => set('taxRate', e.target.value)} /></Field>
            <Field label="Tax registration no."><Input value={s.taxNumber} onChange={(e) => set('taxNumber', e.target.value)} /></Field>
            <Field label="Service charge %"><Input type="number" step="0.01" value={s.serviceChargeRate} onChange={(e) => set('serviceChargeRate', e.target.value)} /></Field>
            <div className="sm:col-span-2"><Toggle checked={s.cashRounding} onChange={(v) => set('cashRounding', v)} label="Round cash bills to 5 sen" description="Card and QR payments are charged the exact amount" /></div>
          </div>
        </Card>
        <Card><CardHeader title="Payment methods" />
          <div className="grid gap-4">
            <Toggle checked={s.paymentMethods.cash} onChange={(v) => setIn('paymentMethods', 'cash', v)} label="Cash" />
            <Toggle checked={s.paymentMethods.card} onChange={(v) => setIn('paymentMethods', 'card', v)} label="Card (terminal)" />
            <Toggle checked={s.paymentMethods.qr} onChange={(v) => setIn('paymentMethods', 'qr', v)} label="DuitNow QR / e-wallet" description="Shows your QR on the customer display with the amount" />
            <div className="grid grid-cols-[140px_1fr] items-start gap-4">
              <ImageField token={token} label="Your DuitNow QR" aspect="aspect-square" value={s.duitnowQrImage || null} onChange={(u) => set('duitnowQrImage', u ?? '')} />
              <p className="pt-7 text-xs text-muted">Upload the DuitNow / e-wallet QR from your bank. The POS and customer display show it with the amount to pay.</p>
            </div>
            {has('crm') && <div className="grid gap-4 rounded-2xl border border-line p-4">
              <Toggle checked={s.loyalty.enabled} onChange={(v) => setIn('loyalty', 'enabled', v)} label="Loyalty points" />
              <div className="grid grid-cols-2 gap-3"><Field label="Points per RM 1"><Input type="number" step="0.1" value={s.loyalty.pointsPerCurrency} onChange={(e) => setIn('loyalty', 'pointsPerCurrency', e.target.value)} /></Field><Field label="RM value of 1 point"><Input type="number" step="0.01" value={s.loyalty.redeemValue} onChange={(e) => setIn('loyalty', 'redeemValue', e.target.value)} /></Field></div>
            </div>}
          </div>
        </Card>
      </div>}

      {tab === 'printer' && <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Receipt printer" subtitle="Default for every POS. Each device can switch to its own Bluetooth/USB printer from the POS menu." icon={<Printer className="size-5" />} />
          <div className="grid gap-4">
            <Field label="Connection"><Segmented value={s.printer.mode} onChange={(v) => setIn('printer', 'mode', v)} options={[{ value: 'browser', label: 'Print dialog' }, { value: 'network', label: 'Network (IP)' }, { value: 'bluetooth', label: 'Bluetooth' }, { value: 'usb', label: 'USB' }]} /></Field>
            {s.printer.mode === 'network' && <div className="grid grid-cols-[1fr_100px] gap-3"><Field label="Printer IP"><Input value={s.printer.host} placeholder="192.168.1.100" onChange={(e) => setIn('printer', 'host', e.target.value)} /></Field><Field label="Port"><Input type="number" value={s.printer.port} onChange={(e) => setIn('printer', 'port', e.target.value)} /></Field></div>}
            <Field label="Paper width"><Segmented value={String(s.printer.width)} onChange={(v) => setIn('printer', 'width', Number(v))} options={[{ value: '80', label: '80 mm' }, { value: '58', label: '58 mm' }]} /></Field>
            <Toggle checked={s.printer.autoPrint} onChange={(v) => setIn('printer', 'autoPrint', v)} label="Print a receipt after every payment" />
            <Toggle checked={s.printer.openDrawerOnCash} onChange={(v) => setIn('printer', 'openDrawerOnCash', v)} label="Open the cash drawer on cash payments" description="The drawer plugs into the printer’s DK port" />
            <Field label="Drawer connector" hint="Most drawers use pin 2. Try pin 5 if the drawer does not open."><Segmented value={String(s.printer.drawerPin)} onChange={(v) => setIn('printer', 'drawerPin', Number(v))} options={[{ value: '0', label: 'Pin 2 (standard)' }, { value: '1', label: 'Pin 5' }]} /></Field>
            <Field label="Receipt footer"><Input value={s.receiptFooter} onChange={(e) => set('receiptFooter', e.target.value)} /></Field>
            <div className="flex flex-wrap gap-2">
              {s.printer.mode === 'network' && <Button variant="secondary" onClick={() => testNetwork('receipt')}>Send test page</Button>}
              {bluetoothSupported() && <Button variant="secondary" icon={<Bluetooth className="size-4" />} onClick={async () => { try { await connectBluetooth(); await printTest('bluetooth', s.storeName, s.printer.width); toast('Bluetooth printer works') } catch (e) { toast((e as Error).message, 'error') } }}>Test Bluetooth printer</Button>}
              {usbSupported() && <Button variant="secondary" icon={<Usb className="size-4" />} onClick={async () => { try { await connectUsb(); await printTest('usb', s.storeName, s.printer.width); toast('USB printer works') } catch (e) { toast((e as Error).message, 'error') } }}>Test USB printer</Button>}
            </div>
          </div>
        </Card>
        <Card><CardHeader title="Kitchen tickets" subtitle="Print each accepted order in the kitchen (in addition to the kitchen display)" />
          <div className="grid gap-4">
            <Field label="Kitchen printer"><Segmented value={s.printer.kitchenMode} onChange={(v) => setIn('printer', 'kitchenMode', v)} options={[{ value: 'none', label: 'Off' }, { value: 'network', label: 'Network (IP)' }]} /></Field>
            {s.printer.kitchenMode === 'network' && <>
              <div className="grid grid-cols-[1fr_100px] gap-3"><Field label="Kitchen printer IP"><Input value={s.printer.kitchenHost} onChange={(e) => setIn('printer', 'kitchenHost', e.target.value)} /></Field><Field label="Port"><Input type="number" value={s.printer.kitchenPort} onChange={(e) => setIn('printer', 'kitchenPort', e.target.value)} /></Field></div>
              <Button variant="secondary" className="w-fit" onClick={() => testNetwork('kitchen')}>Send test page</Button>
            </>}
            <p className="text-xs text-muted">Network printing is done by the print service, so the server must be on the same network as the printer. Bluetooth and USB printers are driven directly by the POS device.</p>
          </div>
        </Card>
      </div>}

      {tab === 'pos' && <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="POS look" subtitle="Applied live on every POS" />
          <div className="grid gap-4">
            <p className="text-sm text-muted">Colours and Aurora / Classic style for the POS are in <button type="button" className="font-bold text-primary" onClick={() => setTab('appearance')}>Appearance</button>.</p>
            <Field label="Product view"><Segmented value={s.posLayout.view} onChange={(v) => setIn('posLayout', 'view', v)} options={[{ value: 'grid', label: 'Grid' }, { value: 'list', label: 'List' }]} /></Field>
            <Field label="Product size"><Segmented value={s.posLayout.tileSize} onChange={(v) => setIn('posLayout', 'tileSize', v)} options={[{ value: 'sm', label: 'Small' }, { value: 'md', label: 'Medium' }, { value: 'lg', label: 'Large' }, { value: 'xl', label: 'Extra large' }]} /></Field>
            <Field label="Category menu position"><Segmented value={s.posLayout.menuPosition ?? 'left'} onChange={(v) => setIn('posLayout', 'menuPosition', v)} options={[{ value: 'left', label: 'Side' }, { value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }]} /></Field>
            <Field label="Category menu size"><Segmented value={s.posLayout.menuSize ?? 'md'} onChange={(v) => setIn('posLayout', 'menuSize', v)} options={[{ value: 'sm', label: 'Small' }, { value: 'md', label: 'Medium' }, { value: 'lg', label: 'Large' }]} /></Field>
            <Field label="Order panel width"><Segmented value={s.posLayout.cartWidth ?? 'md'} onChange={(v) => setIn('posLayout', 'cartWidth', v)} options={[{ value: 'sm', label: 'Narrow' }, { value: 'md', label: 'Normal' }, { value: 'lg', label: 'Wide' }]} /></Field>
            <Toggle checked={s.posLayout.showImages} onChange={(v) => setIn('posLayout', 'showImages', v)} label="Show dish photos" />
            <Toggle checked={s.posLayout.showStock} onChange={(v) => setIn('posLayout', 'showStock', v)} label="Show stock left" />
            <Field label="New orders start as"><Segmented value={s.defaultOrderType} onChange={(v) => set('defaultOrderType', v)} options={[{ value: 'dine_in', label: 'Dine-in' }, { value: 'takeaway', label: 'Takeaway' }]} /></Field>
          </div>
        </Card>
        <Card><CardHeader title="Customer display" subtitle="The second screen facing the customer" />
          <Field label="Scrolling message"><Textarea value={s.ticker} onChange={(e) => set('ticker', e.target.value)} placeholder="Free Wi-Fi: Mamu-Guest · Thank you for dining with us!" /></Field>
        </Card>
      </div>}

      {tab === 'kds' && (() => {
        const kds: KdsSettings = { ...KDS_DEFAULTS, ...s.kds, types: { ...KDS_DEFAULTS.types, ...s.kds?.types }, channels: { ...KDS_DEFAULTS.channels, ...s.kds?.channels } }
        const setKds = (k: Partial<KdsSettings>) => set('kds', { ...kds, ...k })
        const swatch = (label: string, value: string, onChange: (v: string) => void) => (
          <Field key={label} label={label}><div className="flex gap-2"><input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-11 w-14 shrink-0 cursor-pointer rounded-xl border border-line bg-surface p-1" /><Input value={value} onChange={(e) => onChange(e.target.value)} /></div></Field>
        )
        const samples: { number: string; type: OrderType; channel: Channel; where: string }[] = [
          { number: 'A012', type: 'dine_in', channel: 'POS', where: 'Table 4' },
          { number: 'Q007', type: 'takeaway', channel: 'QR', where: 'Takeaway' },
          { number: 'K003', type: 'dine_in', channel: 'KIOSK', where: 'Table 9' },
          { number: 'M021', type: 'delivery', channel: 'MOBILE', where: 'Delivery' },
        ]
        return <div className="grid gap-6 lg:grid-cols-2">
          <Card><CardHeader title="Ticket colours" subtitle="Each kitchen ticket gets a coloured band so cooks can tell orders apart at a glance. Applied live on every kitchen display." />
            <div className="grid gap-5">
              <Field label="Colour tickets by"><Segmented value={kds.colorBy} onChange={(v) => setKds({ colorBy: v })} options={[{ value: 'type', label: 'Order type' }, { value: 'channel', label: 'Where it came from' }, { value: 'off', label: 'Off' }]} /></Field>
              {kds.colorBy === 'type' && <div className="grid gap-4 sm:grid-cols-3">{(Object.keys(ORDER_TYPE_LABELS) as OrderType[]).map((k) => swatch(ORDER_TYPE_LABELS[k], kds.types[k], (v) => setKds({ types: { ...kds.types, [k]: v } })))}</div>}
              {kds.colorBy === 'channel' && <div className="grid gap-4 sm:grid-cols-2">{(Object.keys(CHANNEL_LABELS) as Channel[]).map((k) => swatch(CHANNEL_LABELS[k], kds.channels[k], (v) => setKds({ channels: { ...kds.channels, [k]: v } })))}</div>}
              {kds.colorBy !== 'off' && <div><Button size="sm" variant="ghost" onClick={() => setKds(kds.colorBy === 'type' ? { types: KDS_DEFAULTS.types } : { channels: KDS_DEFAULTS.channels })}>Reset to default colours</Button></div>}
              <p className="text-xs text-muted">Late tickets still turn amber after 10 minutes and red after 20, whatever colour you choose.</p>
            </div>
          </Card>
          <Card><CardHeader title="Preview" subtitle="How tickets look on the kitchen display" />
            <div className="grid gap-3 sm:grid-cols-2">
              {samples.map((t) => {
                const c = kdsColor(kds, t)
                return (
                  <div key={t.number} className="overflow-hidden rounded-2xl border-2 border-line bg-surface">
                    {c && <div className="flex justify-between px-3 py-1 text-xs font-extrabold uppercase tracking-wide" style={{ background: c, color: textOn(c) }}><span>{kds.colorBy === 'channel' ? CHANNEL_LABELS[t.channel] : ORDER_TYPE_LABELS[t.type]}</span><span className="opacity-80">{kds.colorBy === 'channel' ? ORDER_TYPE_LABELS[t.type] : CHANNEL_LABELS[t.channel]}</span></div>}
                    <div className="p-3"><div className="font-display text-xl font-extrabold">#{t.number}</div><div className="text-xs font-semibold text-muted">{t.where}{c ? '' : ` · ${CHANNEL_LABELS[t.channel]}`}</div><div className="mt-2 text-sm"><b>2</b> Nasi lemak</div></div>
                  </div>
                )
              })}
            </div>
          </Card>
        </div>
      })()}

      {tab === 'channels' && <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="QR table ordering" subtitle={has('qr_ordering') ? 'Guests order from the QR code on their table' : 'Upgrade to Standard to take orders from QR codes'} />
          <div className="grid gap-4">
            <Toggle disabled={!has('qr_ordering')} checked={s.qrAutoAccept} onChange={(v) => set('qrAutoAccept', v)} label="Send QR orders straight to the kitchen" description="Off: staff accept each order on the POS first (recommended)" />
            <Toggle disabled={!has('qr_ordering')} checked={s.qrRequireName} onChange={(v) => set('qrRequireName', v)} label="Ask guests for their name" />
            <Toggle disabled={!has('qr_ordering')} checked={s.qrAllowTakeaway} onChange={(v) => set('qrAllowTakeaway', v)} label="Allow takeaway from the table QR" />
          </div>
        </Card>
        <Card><CardHeader title="Self-ordering kiosk" subtitle={has('kiosk') ? 'Kiosks paired under Devices' : 'Kiosks are part of the Premium plan'} />
          <div className="grid gap-4">
            <Toggle disabled={!has('kiosk')} checked={s.kioskDineIn} onChange={(v) => set('kioskDineIn', v)} label="Offer “Eat here” on the kiosk" />
            <Toggle disabled={!has('kiosk')} checked={s.kioskAutoAccept} onChange={(v) => set('kioskAutoAccept', v)} label="Send kiosk orders straight to the kitchen" description="Off: the guest pays at the counter and staff accept the order" />
          </div>
        </Card>
      </div>}

      {tab === 'email' && <Card className="max-w-2xl"><CardHeader title="Daily sales report" subtitle={mail?.smtpConfigured ? 'Emailed every day at the time you choose' : 'Email is not set up on this server yet (MAIL_HOST in .env). You can still save your settings.'} />
        <div className="grid gap-4">
          <Toggle checked={!!m.enabled} onChange={(v) => setM({ ...m, enabled: v })} label="Send the daily report" />
          <Field label="Send to" hint="Comma-separated emails"><Input value={m.recipientsText ?? ''} onChange={(e) => setM({ ...m, recipientsText: e.target.value })} /></Field>
          <Field label="Time"><Input type="time" value={m.sendTime ?? '22:00'} onChange={(e) => setM({ ...m, sendTime: e.target.value })} className="w-40" /></Field>
          {m.lastSentAt && <p className="text-xs text-muted">Last sent {new Date(m.lastSentAt).toLocaleString()}{m.lastError ? ` · error: ${m.lastError}` : ''}</p>}
          <Button variant="secondary" className="w-fit" onClick={async () => { try { await api('/print/mail/test', { method: 'POST', token }); toast("Today's report sent") } catch (e) { toast((e as Error).message, 'error') } }}>Send today’s report now</Button>
        </div>
      </Card>}
    </>
  )
}
