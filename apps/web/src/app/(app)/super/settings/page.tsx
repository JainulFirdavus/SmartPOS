'use client'

import { useEffect, useState } from 'react'
import { KeyRound, Palette, Save } from 'lucide-react'
import { AppearanceEditor } from '@/components/appearance-editor'
import { DEFAULT_APPEARANCE, type Appearance } from '@/components/theme'
import { Button, Card, CardHeader, Field, Input, PageHeader, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { readSuperAppearance, saveSuperAppearance, useSuper } from '../session'

/** Super admin settings: the console's look (Aurora / Classic, light / dark, accent) and your password. */
export default function SuperSettings() {
  const { token } = useSuper()
  const { toast } = useUI()
  const [look, setLook] = useState<Appearance>(DEFAULT_APPEARANCE.super)
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' })
  const [busy, setBusy] = useState(false)
  useEffect(() => setLook(readSuperAppearance()), [])

  return (
    <>
      <PageHeader title="Settings" subtitle="Your super admin console. Restaurant settings live in each restaurant’s admin portal (Restaurants → Log in as → Settings)." />
      <div className="grid gap-6">
        <Card>
          <CardHeader title="Appearance" subtitle="Saved in this browser. Changes apply as you pick them." icon={<Palette className="size-5" />} action={<Button variant="secondary" size="sm" onClick={() => { setLook(DEFAULT_APPEARANCE.super); saveSuperAppearance(DEFAULT_APPEARANCE.super) }}>Reset</Button>} />
          <AppearanceEditor portal="super" value={look} onChange={(a) => { setLook(a); saveSuperAppearance(a) }} />
        </Card>
        <Card className="max-w-xl">
          <CardHeader title="Change password" icon={<KeyRound className="size-5" />} />
          <div className="grid gap-4">
            <Field label="Current password"><Input type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></Field>
            <Field label="New password" hint="At least 8 characters"><Input type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></Field>
            <Button className="w-fit" loading={busy} icon={<Save className="size-4" />} disabled={!pw.currentPassword || pw.newPassword.length < 8} onClick={async () => {
              setBusy(true)
              try { await api('/identity/auth/change-password', { body: pw, token }); toast('Password changed'); setPw({ currentPassword: '', newPassword: '' }) } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
            }}>Change password</Button>
          </div>
        </Card>
      </div>
    </>
  )
}
