'use client'

import { Store } from 'lucide-react'
import { Select } from '@/components/ui'
import { useAdmin } from './session'

/** "All branches / Branch A / Branch B" switch shown in page headers when the restaurant has more than one outlet. */
export function BranchPicker() {
  const { me, branch, setBranch, multiBranch } = useAdmin()
  if (!multiBranch) return null
  return (
    <label className="relative flex items-center">
      <Store className="pointer-events-none absolute left-3 size-4 text-muted" />
      <span className="sr-only">Branch</span>
      <Select className="!h-9 w-auto min-w-44 pl-9 text-sm font-semibold" value={branch ?? ''} onChange={(e) => setBranch(e.target.value || null)}>
        <option value="">All branches</option>
        {me.outlets.map((o) => <option key={o.id} value={o.id}>{o.name}{o.isActive ? '' : ' (closed)'}</option>)}
      </Select>
    </label>
  )
}

/** Appends the branch filter to an API path. */
export const withBranch = (path: string, branchQs: string) => (branchQs ? `${path}${path.includes('?') ? '&' : '?'}${branchQs}` : path)
