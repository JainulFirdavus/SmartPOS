'use client'

import { useEffect, useState } from 'react'
import { Bluetooth, Printer, Save, Usb } from 'lucide-react'
import { Button, Card, CardHeader, Field, Input, PageHeader, Segmented, Select, Spinner, Tabs, Textarea, Toggle, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { bluetoothSupported, connectBluetooth, connectUsb, printTest, usbSupported } from '@/lib/printing'
import { useAdmin } from '../session'

type S = Record<string, any>
type Tab = 'business' | 'tax' | 'printer' | 'pos' | 'channels' | 'email'

export default function SettingsPage() {
  const { token, me, refresh, has } = useAdmin()
  const { toast } = useUI()
  const { data } = useData<S>('/orders/settings', token)
  const { data: mail, reload: reloadMail } = useData<S>('/print/mail', token)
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
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'business', label: 'Business' }, { value: 'tax', label: 'Tax & payments' }, { value: 'printer', label: 'Receipts & printers' }, { value: 'pos', label: 'POS screen' }, { value: 'channels', label: 'QR & kiosk' }, { value: 'email', label: 'Daily report email' }]} />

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
            <Field label="Store name"><Input value={s.storeName} onChange={(e) => set('storeName', e.target.value)} /></Field>
            <Field label="Address"><Textarea value={s.address} onChange={(e) => set('address', e.target.value)} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Phone"><Input value={s.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
              <Field label="Currency"><Select value={s.currency} onChange={(e) => set('currency', e.target.value)}>{['MYR', 'SGD', 'IDR', 'THB', 'INR', 'USD', 'AED'].map((c) => <option key={c}>{c}</option>)}</Select></Field>
            </div>
          </div>
        </Card>
      </div>}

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
            <Field label="DuitNow QR image URL or upload in Menu design" hint="Paste an image link (https://…)"><Input value={s.duitnowQrImage} onChange={(e) => set('duitnowQrImage', e.target.value)} /></Field>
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
            <Field label="Theme"><div className="grid grid-cols-4 gap-2">{[['service', '#0f1115', '#f97316'], ['midnight', '#0b1020', '#6366f1'], ['forest', '#08130f', '#10b981'], ['ember', '#160c0a', '#ef4444'], ['pearl', '#f4f4f5', '#f97316'], ['sky', '#eff6ff', '#0284c7'], ['sunrise', '#fffbeb', '#f59e0b']].map(([k, bg, ac]) => (
              <button key={k} type="button" onClick={() => set('posTheme', k)} className={`rounded-2xl border-2 p-2 text-left text-xs font-bold capitalize ${s.posTheme === k ? 'border-primary' : 'border-line'}`}><span className="mb-1.5 flex h-10 items-end rounded-xl p-1.5" style={{ background: bg }}><span className="h-3 w-8 rounded-full" style={{ background: ac }} /></span>{k}</button>
            ))}</div></Field>
            <Field label="Menu view"><Segmented value={s.posLayout.view} onChange={(v) => setIn('posLayout', 'view', v)} options={[{ value: 'grid', label: 'Tiles' }, { value: 'list', label: 'List' }]} /></Field>
            <Field label="Tile size"><Segmented value={s.posLayout.tileSize} onChange={(v) => setIn('posLayout', 'tileSize', v)} options={[{ value: 'sm', label: 'S' }, { value: 'md', label: 'M' }, { value: 'lg', label: 'L' }, { value: 'xl', label: 'XL' }]} /></Field>
            <Toggle checked={s.posLayout.showImages} onChange={(v) => setIn('posLayout', 'showImages', v)} label="Show dish photos" />
            <Toggle checked={s.posLayout.showStock} onChange={(v) => setIn('posLayout', 'showStock', v)} label="Show stock left" />
            <Field label="New orders start as"><Segmented value={s.defaultOrderType} onChange={(v) => set('defaultOrderType', v)} options={[{ value: 'dine_in', label: 'Dine-in' }, { value: 'takeaway', label: 'Takeaway' }]} /></Field>
          </div>
        </Card>
        <Card><CardHeader title="Customer display" subtitle="The second screen facing the customer" />
          <Field label="Scrolling message"><Textarea value={s.ticker} onChange={(e) => set('ticker', e.target.value)} placeholder="Free Wi-Fi: Mamu-Guest · Thank you for dining with us!" /></Field>
        </Card>
      </div>}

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
