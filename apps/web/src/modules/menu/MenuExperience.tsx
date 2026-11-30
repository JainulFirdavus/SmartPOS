'use client'

/**
 * Guest QR menu — MenuLister's MenuBrowseExperience UI, kept as-is, with an ordering layer on top:
 * "+" buttons, a dish sheet with options and quantity, a floating cart bar and a checkout sheet.
 * Without `table` it is the read-only digital menu (MenuLister behaviour).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode, TouchEvent as ReactTouchEvent } from 'react'
import { useRouter } from 'next/navigation'
import type { MenuCategory, MenuItem, PublicMenu } from './types'
import { resolveMenuTheme } from './menu-themes'
import { useRealtime } from '@/lib/socket'

export type ModifierGroup = { id: string; name: string; minSelect: number; maxSelect: number; modifiers: { id: string; name: string; priceDelta: number; isAvailable: boolean }[] }
export type OrderMenu = PublicMenu & { merchantId?: string; modifierGroups?: ModifierGroup[]; ordering?: { qrOrdering: boolean; crm: boolean } }
type MenuDish = MenuItem & { modifierGroupIds?: string[] }
export type TableInfo = { token: string; name: string; requireName: boolean; allowTakeaway: boolean; enabled: boolean; crm: boolean }
type CartLine = { key: string; itemId: string; name: string; qty: number; unit: number; modifierIds: string[]; modifierNames: string[]; note: string }

function categorySymbol(name: string) {
  const value = name.toLowerCase()
  if (/drink|beverage|coffee|tea|juice|minum|jus/.test(value)) return '🧋'
  if (/roti|bread|naan|tosai/.test(value)) return '🫓'
  if (/dessert|sweet|cake/.test(value)) return '🍰'
  if (/side|snack|starter/.test(value)) return '🍢'
  if (/rice|nasi|set|meal/.test(value)) return '🍛'
  return '🍽️'
}

function pricing(item: MenuItem) {
  const original = Number(item.price)
  const discount = Math.max(0, Math.min(100, Number(item.discountPercent) || 0))
  const applyDiscount = (amount: number) => (discount ? Math.round(amount * (100 - discount)) / 100 : amount)
  const sale = applyDiscount(original)
  const originalMax = item.priceMax != null && Number(item.priceMax) > original ? Number(item.priceMax) : null
  const saleMax = originalMax == null ? null : applyDiscount(originalMax)
  return { original, discount, sale, originalMax, saleMax }
}

const PRICE_UNIT_LABEL: Record<string, string> = { SET: 'set', PIECE: 'pc' }

const ChefIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 19h12v-2.2a4.5 4.5 0 0 0 1.4-8.77A5.5 5.5 0 0 0 9 6.1 4.6 4.6 0 0 0 5.5 14.8V19Zm2-2v-3.4l-.8-.25A2.6 2.6 0 0 1 8 8.3l1.12.35.3-1.14a3.5 3.5 0 0 1 6.85.36l.12 1.13 1.1-.27a2.5 2.5 0 0 1 .64 4.95l-.77.1V17H8Zm-1 4h10v1H7z" /></svg>
const SearchIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 4a6.5 6.5 0 1 0 4 11.6l4.2 4.2 1.4-1.4-4.2-4.2A6.5 6.5 0 0 0 10.5 4Zm0 2a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Z" /></svg>
const CloseIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6 10.6 12 5 6.4Z" /></svg>
const StarIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z" /></svg>
const ChiliIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.9 7.4c-2.2-.8-4.3.4-5.3 2.7-1.3 2.9-3.4 5.4-7.3 7.1-.8.3-.7 1.5.2 1.7 6.2 1.5 12.2-1.4 13.9-6.6.7-2.1.1-4-1.5-4.9Z" /><path d="M14.3 7.6c1-1.3 2.6-1.8 4.2-1.2.9.3 1.5 1 1.8 1.8l-1.5.3c-.2-.4-.5-.7-.9-.8-1-.4-2-.1-2.6.7Z" /><path d="M18 6.4c0-1.6.8-3 2.2-3.8l.8 1.3c-.9.5-1.4 1.4-1.4 2.5Z" /></svg>
const LeafIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 4C11 4 5.5 8.5 5.5 15.5c0 1.1.2 2 .5 2.8L4 20.3 5.4 21.7l2-2c.9.4 1.9.6 3 .6C17 20.3 20 13.5 20 4Zm-9.6 12.6-1.2-1.2c2.6-3 5.3-5 8.4-6.6-2.6 2-5 4.5-7.2 7.8Z" /></svg>
const PlusIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z" /></svg>
const MinusIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11h14v2H5z" /></svg>
const BagIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7V6a5 5 0 0 1 10 0v1h3l-1 14H5L4 7h3Zm2 0h6V6a3 3 0 0 0-6 0v1Z" /></svg>
const BellIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3h-3v1.16A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z" /></svg>

function FlagIcons({ item }: { item: MenuItem }) {
  const flags: { key: string; label: string; icon: ReactNode }[] = []
  if (item.isChefSpecial) flags.push({ key: 'chef', label: 'Chef special', icon: <ChefIcon /> })
  if (item.isPopular) flags.push({ key: 'popular', label: 'Popular', icon: <StarIcon /> })
  if (item.isSpicy) flags.push({ key: 'spicy', label: 'Spicy', icon: <ChiliIcon /> })
  if (item.isVegetarian) flags.push({ key: 'veg', label: 'Vegetarian', icon: <LeafIcon /> })
  if (!flags.length) return null
  return <span className="mb-flag-icons">{flags.map((flag) => <span key={flag.key} className={`mb-flag-icon ${flag.key}`} role="img" aria-label={flag.label} title={flag.label}>{flag.icon}</span>)}</span>
}

const FLAG_TAGS = new Set(['popular', 'spicy', 'vegetarian', 'veg', 'chef special', "chef's special"])

function DishBadges({ item, limit }: { item: MenuItem; limit?: number }) {
  const badges = [
    item.isChefSpecial && <span className="mb-badge chef" key="chef" role="img" aria-label="Chef special" title="Chef special"><ChefIcon /></span>,
    item.isPopular && <span className="mb-badge popular" key="popular">★ Popular</span>,
    item.isSpicy && <span className="mb-badge spicy" key="spicy">🌶 Spicy</span>,
    item.isVegetarian && <span className="mb-badge veg" key="veg">● Vegetarian</span>,
    ...(item.tags || []).filter((tag) => !FLAG_TAGS.has(tag.trim().toLocaleLowerCase())).map((tag) => <span className="mb-badge tag" key={`tag-${tag}`}>{tag}</span>),
  ].filter(Boolean)
  if (!badges.length) return null
  const shown = limit ? badges.slice(0, limit) : badges
  const hidden = badges.length - shown.length
  return <div className="mb-badges">{shown}{hidden > 0 && <span className="mb-badge more">+{hidden}</span>}</div>
}

function DishImage({ item, category, className = '' }: { item: MenuItem; category: MenuCategory; className?: string }) {
  const { discount } = pricing(item)
  return <div className={`mb-dish-media ${className}`}>
    {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" decoding="async" /> : <span className="mb-dish-placeholder" aria-hidden="true">{categorySymbol(category.name)}</span>}
    {discount > 0 && <span className="mb-dish-discount">-{discount}%</span>}
  </div>
}

type Selected = { item: MenuDish; category: MenuCategory }

/** Live menu: re-fetches when the restaurant edits its menu (realtime "menu.changed"). */
export default function MenuExperience({ menu: renderedMenu, table }: { menu: OrderMenu; table?: TableInfo }) {
  const [menu, setMenu] = useState(renderedMenu)
  useEffect(() => setMenu(renderedMenu), [renderedMenu])
  useRealtime(null, async (e) => {
    if (e.type !== 'menu.changed') return
    const res = await fetch(`/api/catalog/public/menu/${encodeURIComponent(renderedMenu.slug)}`, { cache: 'no-store' })
    if (res.ok) setMenu(await res.json())
  }, { watch: { menu: renderedMenu.slug } })
  return <MenuBrowseView menu={menu} table={table && table.enabled && menu.ordering?.qrOrdering ? table : undefined} />
}

function MenuBrowseView({ menu, table }: { menu: OrderMenu; table?: TableInfo }) {
  const router = useRouter()
  const dishLayout = menu.dishLayout || 'LIST'
  const dishGridColumns = menu.dishGridColumns === 3 ? 3 : 2
  const categoryPosition = menu.categoryPosition === 'BOTTOM' || menu.categoryPosition === 'SIDE' ? menu.categoryPosition : 'TOP'
  const categoryImages = menu.categoryImages !== false
  const categoryStyle = menu.categoryStyle === 'CIRCLE' && categoryImages ? 'CIRCLE' : 'PILL'
  const menuTheme = resolveMenuTheme(menu.menuTheme)
  const menuBackgroundOpacity = typeof menu.menuBackgroundOpacity === 'number' ? menu.menuBackgroundOpacity : 0.18
  const [search, setSearch] = useState('')
  const [activeCategory, setActiveCategory] = useState<string | null>(null)
  const [compactHeader, setCompactHeader] = useState(false)
  const [selected, setSelected] = useState<Selected | null>(null)
  const [copiedPromotion, setCopiedPromotion] = useState<string | null>(null)
  const [offerSheet, setOfferSheet] = useState<'closed' | 'open' | 'closing'>('closed')
  const offerSheetRef = useRef<HTMLElement>(null)
  const dragStart = useRef<number | null>(null)
  const heroRef = useRef<HTMLElement>(null)
  const stickyRef = useRef<HTMLDivElement>(null)
  const chipTrack = useRef<HTMLDivElement>(null)
  const scrollLock = useRef(0)

  /* ---- ordering state ---- */
  const cartKey = table ? `rp.cart.${table.token}` : ''
  const [cart, setCart] = useState<CartLine[]>([])
  const [cartOpen, setCartOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (!cartKey) return
    try { setCart(JSON.parse(localStorage.getItem(cartKey) || '[]')) } catch { /* ignore */ }
  }, [cartKey])
  useEffect(() => {
    if (!cartKey) return
    try { localStorage.setItem(cartKey, JSON.stringify(cart)) } catch { /* ignore */ }
  }, [cart, cartKey])
  const flash = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 2200)
  }, [])
  const qtyOf = useCallback((itemId: string) => cart.filter((l) => l.itemId === itemId).reduce((s, l) => s + l.qty, 0), [cart])
  const cartCount = cart.reduce((s, l) => s + l.qty, 0)
  const cartTotal = Math.round(cart.reduce((s, l) => s + l.unit * l.qty, 0) * 100) / 100
  const groupsFor = useCallback((item: MenuDish) => (item.modifierGroupIds ?? []).map((id) => menu.modifierGroups?.find((g) => g.id === id)).filter(Boolean) as ModifierGroup[], [menu.modifierGroups])

  const addLine = useCallback((item: MenuDish, qty: number, modifierIds: string[], note: string) => {
    const { sale } = pricing(item)
    const mods = groupsFor(item).flatMap((g) => g.modifiers).filter((m) => modifierIds.includes(m.id))
    const unit = Math.round((sale + mods.reduce((s, m) => s + m.priceDelta, 0)) * 100) / 100
    const key = `${item.id}|${[...modifierIds].sort().join(',')}|${note.trim()}`
    setCart((c) => {
      const found = c.find((l) => l.key === key)
      if (found) return c.map((l) => (l.key === key ? { ...l, qty: Math.min(99, l.qty + qty) } : l))
      return [...c, { key, itemId: item.id, name: item.name, qty, unit, modifierIds, modifierNames: mods.map((m) => m.name), note: note.trim() }]
    })
    flash(`Added ${qty} × ${item.name}`)
  }, [groupsFor, flash])

  const quickAdd = (item: MenuDish, category: MenuCategory) => {
    if (item.isAvailable === false) return
    const groups = groupsFor(item)
    if (groups.some((g) => g.minSelect > 0) || groups.length) return setSelected({ item, category })
    addLine(item, 1, [], '')
  }

  const categories = useMemo(() => menu.categories.filter((category) => category.items.length > 0), [menu.categories])
  const query = search.trim().toLocaleLowerCase()
  const filteredCategories = useMemo(() => categories.map((category) => ({
    ...category,
    items: category.items.filter((item) => !query || [item.name, item.description, category.name, ...(item.tags || [])].some((value) => value?.toLocaleLowerCase().includes(query))),
  })).filter((category) => category.items.length > 0), [categories, query])
  const featured = useMemo(() => categories.flatMap((category) => category.items.filter((item) => item.isPopular || item.isChefSpecial).map((item) => ({ item, category }))).slice(0, 10), [categories])
  const resultCount = filteredCategories.reduce((count, category) => count + category.items.length, 0)
  const promotions = menu.promotions || []
  const heroImage = (menu.coverImageEnabled && menu.coverImageUrl) || (menu.menuHeaderImageEnabled && menu.menuHeaderImageUrl) || null
  const offerImage = heroImage || categories.flatMap((category) => category.items).find((item) => item.imageUrl)?.imageUrl || null
  const money = useCallback((amount: number) => new Intl.NumberFormat('en', { style: 'currency', currency: menu.currency }).format(amount), [menu.currency])
  const priceText = useCallback((item: MenuItem) => {
    const { sale, saleMax, original, originalMax, discount } = pricing(item)
    const plain = (amount: number) => amount.toFixed(2)
    const unit = PRICE_UNIT_LABEL[item.priceUnit || '']
    return <>
      <span className="mb-price-value">{money(sale)}{saleMax != null && <>–{plain(saleMax)}</>}{unit && <small className="mb-price-unit"> / {unit}</small>}</span>
      {discount > 0 && <del>{money(original)}{originalMax != null && <>–{plain(originalMax)}</>}</del>}
    </>
  }, [money])
  const spokenPrice = useCallback((item: MenuItem) => {
    const { sale, saleMax } = pricing(item)
    const unit = item.priceUnit === 'SET' ? ' per set' : item.priceUnit === 'PIECE' ? ' per piece' : ''
    return `${money(sale)}${saleMax != null ? ` to ${money(saleMax)}` : ''}${unit}`
  }, [money])

  const stickyOffset = useCallback(() => stickyRef.current?.offsetHeight || 0, [])

  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const heroBottom = heroRef.current?.getBoundingClientRect().bottom ?? 0
      setCompactHeader(heroBottom < 40)
      if (Date.now() < scrollLock.current) return
      const line = stickyOffset() + 24
      let current: string | null = null
      for (const category of filteredCategories) {
        const section = document.getElementById(`cat-${category.id}`)
        if (section && section.getBoundingClientRect().top <= line) current = category.id
      }
      setActiveCategory(current ?? filteredCategories[0]?.id ?? null)
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (frame) cancelAnimationFrame(frame) }
  }, [filteredCategories, stickyOffset])

  useEffect(() => {
    const track = chipTrack.current
    const chip = activeCategory ? track?.querySelector<HTMLElement>(`[data-chip="${activeCategory}"]`) : null
    if (!track || !chip) return
    if (categoryPosition === 'SIDE') {
      track.scrollTo({ top: Math.max(0, chip.offsetTop - (track.clientHeight - chip.offsetHeight) / 2), behavior: 'smooth' })
      return
    }
    track.scrollTo({ left: Math.max(0, chip.offsetLeft - (track.clientWidth - chip.offsetWidth) / 2), behavior: 'smooth' })
  }, [activeCategory, categoryPosition])

  useEffect(() => {
    const sticky = stickyRef.current
    const main = sticky?.closest<HTMLElement>('.mb')
    if (categoryPosition !== 'SIDE' || !sticky || !main) return
    const sync = () => main.style.setProperty('--mb-sticky-h', `${sticky.offsetHeight}px`)
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(sticky)
    return () => observer.disconnect()
  }, [categoryPosition])

  function jumpToCategory(id: string) {
    const section = document.getElementById(`cat-${id}`)
    if (!section) return
    setActiveCategory(id)
    scrollLock.current = Date.now() + 800
    window.scrollTo({ top: section.getBoundingClientRect().top + window.scrollY - (stickyOffset() + 12), behavior: 'smooth' })
  }

  async function copyPromotion(id: string, code: string | null | undefined, title: string, discountLabel: string) {
    try {
      await navigator.clipboard.writeText(code || `${title} — ${discountLabel}`)
      setCopiedPromotion(id)
      window.setTimeout(() => setCopiedPromotion((current) => (current === id ? null : current)), 2200)
    } catch {
      setCopiedPromotion(null)
    }
  }

  useEffect(() => {
    if (!selected && !cartOpen) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setSelected(null); setCartOpen(false) } }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', closeOnEscape) }
  }, [selected, cartOpen])

  useEffect(() => {
    if (!promotions.length) return
    const key = `mb-offers-seen:${menu.slug}`
    try { if (sessionStorage.getItem(key)) return } catch { /* storage blocked */ }
    const timer = window.setTimeout(() => {
      try { sessionStorage.setItem(key, '1') } catch { /* ignore */ }
      setOfferSheet('open')
    }, 650)
    return () => window.clearTimeout(timer)
  }, [promotions.length, menu.slug])

  const closeOffers = useCallback(() => {
    setOfferSheet((state) => (state === 'open' ? 'closing' : state))
    window.setTimeout(() => setOfferSheet('closed'), 280)
  }, [])

  useEffect(() => {
    if (offerSheet !== 'open') return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') closeOffers() }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', closeOnEscape) }
  }, [offerSheet, closeOffers])

  function onSheetTouchStart(event: ReactTouchEvent) {
    const sheet = offerSheetRef.current
    if (sheet && sheet.scrollTop <= 0) dragStart.current = event.touches[0].clientY
  }
  function onSheetTouchMove(event: ReactTouchEvent) {
    const sheet = offerSheetRef.current
    if (dragStart.current === null || !sheet) return
    sheet.style.transition = 'none'
    sheet.style.transform = `translateY(${Math.max(0, event.touches[0].clientY - dragStart.current)}px)`
  }
  function onSheetTouchEnd(event: ReactTouchEvent) {
    const sheet = offerSheetRef.current
    if (dragStart.current === null || !sheet) return
    const distance = event.changedTouches[0].clientY - dragStart.current
    dragStart.current = null
    sheet.style.transition = ''
    sheet.style.transform = ''
    if (distance > 90) closeOffers()
  }

  async function callWaiter(reason: 'waiter' | 'bill') {
    if (!table) return
    const res = await fetch(`/api/orders/public/tables/${table.token}/call`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ reason }) })
    flash(res.ok ? (reason === 'bill' ? 'We will bring your bill shortly' : 'A waiter is on the way') : 'Please try again in a moment')
  }

  const renderOffer = (promotion: NonNullable<PublicMenu['promotions']>[number]) => <article className="mb-offer" key={promotion.id} style={{ '--mb-offer-image': offerImage ? `url("${offerImage}")` : 'none' } as CSSProperties}>
    <span className="mb-offer-eyebrow">Limited offer</span>
    <strong className="mb-offer-discount">{promotion.discountLabel}</strong>
    <h3>{promotion.title}</h3>
    {promotion.description && <p>{promotion.description}</p>}
    <div className="mb-offer-actions">
      {promotion.promoCode && <span className="mb-offer-code">{promotion.promoCode}</span>}
      <button type="button" onClick={() => void copyPromotion(promotion.id, promotion.promoCode, promotion.title, promotion.discountLabel)}>{copiedPromotion === promotion.id ? '✓ Copied' : promotion.promoCode ? 'Copy code' : 'Copy offer'}</button>
    </div>
  </article>

  const chipRail = <nav className={`mb-chips ${categoryStyle === 'CIRCLE' ? 'mb-chips-circle' : ''} ${categoryImages ? '' : 'mb-chips-text'} ${categoryPosition === 'BOTTOM' ? 'mb-chips-dock' : ''}`} aria-label="Menu categories">
    <div className="mb-chip-track" ref={chipTrack}>
      {(query ? filteredCategories : categories).map((category) => {
        const image = category.imageUrl || category.items.find((item) => item.imageUrl)?.imageUrl
        const active = activeCategory === category.id
        return <button type="button" key={category.id} data-chip={category.id} className={`mb-chip ${active ? 'is-active' : ''}`} aria-current={active ? 'true' : undefined} onClick={() => jumpToCategory(category.id)}>
          {categoryImages && <span className="mb-chip-icon">{image ? <img src={image} alt="" loading="lazy" /> : <span aria-hidden="true">{categorySymbol(category.name)}</span>}</span>}
          <span className="mb-chip-label">{category.name}</span>
        </button>
      })}
    </div>
  </nav>

  const sideNav = <nav className={`mb-side ${categoryStyle === 'CIRCLE' ? 'mb-side-circle' : ''} ${categoryImages ? '' : 'mb-side-text'}`} aria-label="Menu categories">
    <div className="mb-side-track" ref={chipTrack}>
      {(query ? filteredCategories : categories).map((category) => {
        const image = category.imageUrl || category.items.find((item) => item.imageUrl)?.imageUrl
        const active = activeCategory === category.id
        return <button type="button" key={category.id} data-chip={category.id} className={`mb-side-item ${active ? 'is-active' : ''}`} aria-current={active ? 'true' : undefined} onClick={() => jumpToCategory(category.id)}>
          {categoryImages && <span className="mb-side-icon">{image ? <img src={image} alt="" loading="lazy" /> : <span aria-hidden="true">{categorySymbol(category.name)}</span>}</span>}
          <span className="mb-side-label">{category.name}</span>
        </button>
      })}
    </div>
  </nav>

  const listClass = `mb-dish-list mb-layout-${dishLayout.toLowerCase()} ${dishLayout === 'GRID' ? `mb-grid-${dishGridColumns}` : ''}`

  const addButton = (item: MenuDish, category: MenuCategory) => {
    if (!table || item.isAvailable === false) return null
    const qty = qtyOf(item.id)
    return <span role="button" tabIndex={0} className={`mbo-add ${qty ? 'has-qty' : ''}`} aria-label={`Add ${item.name}`} onClick={(e) => { e.stopPropagation(); quickAdd(item, category) }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); quickAdd(item, category) } }}>
      {qty ? <b>{qty}</b> : <PlusIcon />}
    </span>
  }

  return <main className={`mb mb-theme-${menuTheme.toLowerCase()} mb-text-${(menu.menuFontSize || 'MEDIUM').toLowerCase()} mb-img-${(menu.dishImageSize || 'MEDIUM').toLowerCase()} ${categoryPosition === 'BOTTOM' ? 'mb-has-dock' : ''} ${categoryPosition === 'SIDE' ? 'mb-has-side' : ''} ${categoryPosition === 'BOTTOM' && categoryStyle === 'CIRCLE' ? 'mb-has-tall-dock' : ''} ${table ? 'mbo-ordering' : ''} ${cartCount ? 'mbo-has-cart' : ''}`} style={{ '--mb-accent': menu.accentColor, '--mb-bg-image': menu.menuBackgroundImageEnabled && menu.menuBackgroundUrl ? `url("${menu.menuBackgroundUrl}")` : 'none', '--mb-bg-opacity': menuBackgroundOpacity } as CSSProperties}>
    {menuTheme === 'AURORA' && <div className="mb-aurora" aria-hidden="true"><i /><i /><i /></div>}
    {menuTheme === 'GRAPHIC' && <div className="mb-graphic" aria-hidden="true"><i /><i /><i /></div>}
    <header className={`mb-hero ${heroImage ? 'has-image' : ''}`} ref={heroRef}>
      {heroImage && <img className="mb-hero-image" src={heroImage} alt="" fetchPriority="high" />}
      <div className="mb-hero-shade" aria-hidden="true" />
      <div className="mb-hero-content">
        <div className="mb-hero-top">
          {menu.logoUrl ? <img className="mb-logo" src={menu.logoUrl} alt="" /> : <span className="mb-logo mb-logo-mark" aria-hidden="true">{menu.name.trim().charAt(0).toUpperCase() || '✦'}</span>}
          <span className="mbo-hero-actions">
            {table && <span className="mb-hero-pill mbo-table-pill">🍽 Table {table.name}</span>}
            {promotions.length > 0 && <button type="button" className="mb-hero-pill" onClick={() => setOfferSheet('open')}><span aria-hidden="true">✦</span>{promotions.length} {promotions.length === 1 ? 'offer' : 'offers'}</button>}
          </span>
        </div>
        <span className="mb-kicker">Welcome to</span>
        <h1>{menu.name}</h1>
        {menu.description && <p>{menu.description}</p>}
        {table && <div className="mbo-call">
          <button type="button" onClick={() => void callWaiter('waiter')}><BellIcon /> Call waiter</button>
          <button type="button" onClick={() => void callWaiter('bill')}>🧾 Ask for bill</button>
        </div>}
      </div>
    </header>

    <div className={`mb-sticky ${compactHeader ? 'is-compact' : ''}`} ref={stickyRef}>
      <div className="mb-sticky-brand" aria-hidden={!compactHeader}>
        {menu.logoUrl ? <img src={menu.logoUrl} alt="" /> : <span>{menu.name.trim().charAt(0).toUpperCase() || '✦'}</span>}
        <strong>{menu.name}</strong>
      </div>
      <label className="mb-search">
        <SearchIcon />
        <input type="search" placeholder="Search dishes, categories, tags" aria-label="Search the menu" value={search} onChange={(event) => setSearch(event.target.value)} />
        {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')}><CloseIcon /></button>}
      </label>
      {categoryPosition === 'TOP' && chipRail}
    </div>

    <div className="mb-body">
      {!query && promotions.length > 0 && <section className="mb-section mb-offers" id="offers" aria-labelledby="mb-offers-title">
        <div className="mb-section-head"><div><span>Just for you</span><h2 id="mb-offers-title">Offers & promotions</h2></div></div>
        <div className="mb-rail">{promotions.map(renderOffer)}</div>
      </section>}

      {!query && featured.length > 0 && <section className={`mb-section mb-featured mb-feat-${(menu.featuredCardStyle || 'CARD').toLowerCase()} mb-feat-${(menu.featuredCardSize || 'MEDIUM').toLowerCase()}`} aria-labelledby="mb-featured-title">
        <div className="mb-section-head"><div><span>Guest favourites</span><h2 id="mb-featured-title">Popular right now</h2></div></div>
        <div className="mb-rail">
          {featured.map(({ item, category }) => <button type="button" className="mb-feature-card" key={`f-${item.id}`} onClick={() => setSelected({ item, category })}>
            <DishImage item={item} category={category} />
            {item.isChefSpecial ? <span className="mb-feature-flag chef" role="img" aria-label="Chef special" title="Chef special"><ChefIcon /></span> : <span className="mb-feature-flag">★ Popular</span>}
            <span className="mb-feature-copy"><strong>{item.name}</strong><span className="mb-price">{priceText(item)}</span></span>
            {addButton(item, category)}
          </button>)}
        </div>
      </section>}

      <section className={`mb-menu ${categoryPosition === 'SIDE' ? 'mb-menu-panel' : ''}`} aria-labelledby="mb-menu-title">
        <div className="mb-menu-head"><span>{query ? 'Search results' : 'Made fresh for you'}</span><h2 id="mb-menu-title">{query ? `${resultCount} ${resultCount === 1 ? 'dish' : 'dishes'} found` : 'Full menu'}</h2></div>
        {filteredCategories.length ? <div className={categoryPosition === 'SIDE' ? 'mb-side-layout' : 'mb-categories'}>{categoryPosition === 'SIDE' && sideNav}<div className="mb-category-stack">{filteredCategories.map((category) => <section className="mb-category" id={`cat-${category.id}`} key={category.id} aria-labelledby={`cat-title-${category.id}`}>
          <div className="mb-category-head">
            <div><h3 id={`cat-title-${category.id}`}>{category.name}</h3>{category.description && <p>{category.description}</p>}</div>
            <span>{category.items.length}</span>
          </div>
          <div className={listClass}>
            {category.items.map((item) => {
              const { discount } = pricing(item)
              return <button type="button" className={`mb-dish ${item.isAvailable === false ? 'is-soldout' : ''}`} key={item.id} onClick={() => setSelected({ item, category })} aria-label={`${item.name}, ${spokenPrice(item)}. View details`}>
                {dishLayout !== 'LIST' && <DishImage item={item} category={category} />}
                <span className="mb-dish-copy">
                  {dishLayout === 'COMPACT' ? <span className="mb-dish-name-row"><strong className="mb-dish-name">{item.name}</strong><FlagIcons item={item} /></span> : <strong className="mb-dish-name">{item.name}</strong>}
                  {dishLayout !== 'COMPACT' && <DishBadges item={item} limit={dishLayout === 'GRID' ? 1 : 3} />}
                  {item.description && dishLayout !== 'GRID' && <span className="mb-dish-desc">{item.description}</span>}
                  <span className={`mb-price ${discount ? 'is-sale' : ''}`}>{priceText(item)}{item.isAvailable === false && <em>Sold out</em>}</span>
                </span>
                {dishLayout === 'LIST' && <DishImage item={item} category={category} />}
                {addButton(item, category)}
              </button>
            })}
          </div>
        </section>)}</div></div> : <div className="mb-empty"><span aria-hidden="true">🔍</span><strong>No dishes match “{search}”</strong><p>Try another dish name, category or tag.</p><button type="button" onClick={() => setSearch('')}>Clear search</button></div>}
      </section>

      <footer className="mb-footer"><strong>{menu.name}</strong><small>Ask our team about allergens or dietary needs.</small></footer>
    </div>

    {categoryPosition === 'BOTTOM' && chipRail}

    {table && cartCount > 0 && !cartOpen && <button type="button" className="mbo-cart-bar" onClick={() => setCartOpen(true)}>
      <span className="mbo-cart-count"><BagIcon /><b>{cartCount}</b></span>
      <span>View order</span>
      <strong>{money(cartTotal)}</strong>
    </button>}

    {toast && <div className="mbo-toast" role="status">{toast}</div>}

    {offerSheet !== 'closed' && <div className={`mb-offer-backdrop ${offerSheet === 'closing' ? 'is-closing' : ''}`} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeOffers() }}>
      <section className={`mb-offer-sheet ${offerSheet === 'closing' ? 'is-closing' : ''}`} ref={offerSheetRef} role="dialog" aria-modal="true" aria-labelledby="mb-offer-sheet-title" onTouchStart={onSheetTouchStart} onTouchMove={onSheetTouchMove} onTouchEnd={onSheetTouchEnd}>
        <span className="mb-offer-sheet-grabber" aria-hidden="true" />
        <div className="mb-offer-sheet-head">
          <span className="mb-offer-sheet-icon" aria-hidden="true">✦</span>
          <div><span>Welcome to {menu.name}</span><h2 id="mb-offer-sheet-title">{promotions.length === 1 ? 'Today’s offer' : `${promotions.length} offers for you`}</h2></div>
          <button type="button" className="mb-offer-sheet-close" aria-label="Close offers" autoFocus onClick={closeOffers}><CloseIcon /></button>
        </div>
        <div className={`mb-offer-sheet-list ${promotions.length > 1 ? 'mb-rail' : ''}`}>{promotions.map(renderOffer)}</div>
        <button type="button" className="mb-offer-sheet-cta" onClick={closeOffers}>Browse the menu</button>
      </section>
    </div>}

    {selected && <DishSheet selected={selected} groups={groupsFor(selected.item)} ordering={!!table} priceText={priceText} money={money} onClose={() => setSelected(null)} onAdd={(qty, mods, note) => { addLine(selected.item, qty, mods, note); setSelected(null) }} />}

    {table && cartOpen && <CartSheet table={table} cart={cart} setCart={setCart} money={money} total={cartTotal} onClose={() => setCartOpen(false)} onPlaced={(token) => { setCart([]); try { localStorage.removeItem(cartKey) } catch { /* ignore */ } router.push(`/order/${token}`) }} />}
  </main>
}

function DishSheet({ selected, groups, ordering, priceText, money, onClose, onAdd }: { selected: Selected; groups: ModifierGroup[]; ordering: boolean; priceText: (i: MenuItem) => ReactNode; money: (n: number) => string; onClose: () => void; onAdd: (qty: number, modifierIds: string[], note: string) => void }) {
  const [qty, setQty] = useState(1)
  const [picked, setPicked] = useState<Record<string, string[]>>({})
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const item = selected.item
  const { discount, sale } = pricing(item)
  const extras = groups.flatMap((g) => g.modifiers.filter((m) => picked[g.id]?.includes(m.id))).reduce((s, m) => s + m.priceDelta, 0)
  const unit = Math.round((sale + extras) * 100) / 100

  const toggle = (g: ModifierGroup, id: string) => {
    setError(null)
    setPicked((p) => {
      const cur = p[g.id] ?? []
      if (g.maxSelect === 1) return { ...p, [g.id]: cur[0] === id && g.minSelect === 0 ? [] : [id] }
      if (cur.includes(id)) return { ...p, [g.id]: cur.filter((x) => x !== id) }
      if (cur.length >= g.maxSelect) return p
      return { ...p, [g.id]: [...cur, id] }
    })
  }
  const submit = () => {
    const missing = groups.find((g) => (picked[g.id]?.length ?? 0) < g.minSelect)
    if (missing) return setError(`Please choose ${missing.name.toLowerCase()}`)
    onAdd(qty, Object.values(picked).flat(), note)
  }

  return <div className="mb-sheet-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="mb-sheet" role="dialog" aria-modal="true" aria-labelledby="mb-sheet-title">
      <div className="mb-sheet-media">
        {item.imageUrl ? <img src={item.imageUrl} alt={item.name} /> : <span aria-hidden="true">{categorySymbol(selected.category.name)}</span>}
        <span className="mb-sheet-grabber" aria-hidden="true" />
        <button type="button" className="mb-sheet-close" aria-label="Close dish details" autoFocus onClick={onClose}><CloseIcon /></button>
      </div>
      <div className="mb-sheet-body">
        <span className="mb-sheet-category">{selected.category.name}</span>
        <h2 id="mb-sheet-title">{item.name}</h2>
        <DishBadges item={item} />
        {item.description && <p>{item.description}</p>}
        <div className="mb-sheet-price">
          <div className={`mb-price ${discount ? 'is-sale' : ''}`}>{priceText(item)}</div>
          {discount > 0 && <span className="mb-sheet-save">Save {discount}%</span>}
        </div>
        {ordering && item.isAvailable !== false && <>
          {groups.map((g) => <fieldset className="mbo-group" key={g.id}>
            <legend>{g.name}<small>{g.minSelect > 0 ? 'Required' : 'Optional'}{g.maxSelect > 1 ? ` · up to ${g.maxSelect}` : ''}</small></legend>
            {g.modifiers.filter((m) => m.isAvailable).map((m) => {
              const on = picked[g.id]?.includes(m.id) ?? false
              return <button type="button" key={m.id} className={`mbo-option ${on ? 'is-on' : ''}`} onClick={() => toggle(g, m.id)} aria-pressed={on}>
                <span className={`mbo-check ${g.maxSelect === 1 ? 'radio' : ''}`} aria-hidden="true" />
                <span>{m.name}</span>
                {m.priceDelta !== 0 && <em>{m.priceDelta > 0 ? '+' : ''}{money(m.priceDelta)}</em>}
              </button>
            })}
          </fieldset>)}
          <label className="mbo-note"><span>Note for the kitchen</span><input value={note} maxLength={120} placeholder="e.g. less oil, no onion" onChange={(e) => setNote(e.target.value)} /></label>
          {error && <p className="mbo-error">{error}</p>}
          <div className="mbo-add-row">
            <div className="mbo-stepper">
              <button type="button" aria-label="Less" onClick={() => setQty((q) => Math.max(1, q - 1))}><MinusIcon /></button>
              <b>{qty}</b>
              <button type="button" aria-label="More" onClick={() => setQty((q) => Math.min(99, q + 1))}><PlusIcon /></button>
            </div>
            <button type="button" className="mbo-primary" onClick={submit}>Add to order · {money(unit * qty)}</button>
          </div>
        </>}
        {item.isAvailable === false && <p className="mbo-error">Sold out right now.</p>}
        <small className="mb-sheet-note">Please ask our team about allergens or dietary needs before ordering.</small>
      </div>
    </section>
  </div>
}

function CartSheet({ table, cart, setCart, money, total, onClose, onPlaced }: { table: TableInfo; cart: CartLine[]; setCart: (fn: (c: CartLine[]) => CartLine[]) => void; money: (n: number) => string; total: number; onClose: () => void; onPlaced: (token: string) => void }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [note, setNote] = useState('')
  const [type, setType] = useState<'dine_in' | 'takeaway'>('dine_in')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('rp.guest') || '{}')
      if (saved.name) setName(saved.name)
      if (saved.phone) setPhone(saved.phone)
    } catch { /* ignore */ }
  }, [])
  const change = (key: string, d: number) => setCart((c) => c.map((l) => (l.key === key ? { ...l, qty: l.qty + d } : l)).filter((l) => l.qty > 0))

  async function place() {
    if (table.requireName && !name.trim()) return setError('Please enter your name')
    setBusy(true)
    setError(null)
    try {
      try { localStorage.setItem('rp.guest', JSON.stringify({ name, phone })) } catch { /* ignore */ }
      const res = await fetch(`/api/orders/public/tables/${table.token}/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type, note: note.trim() || undefined, customerName: name.trim() || undefined, customerPhone: phone.trim() || undefined, lines: cart.map((l) => ({ itemId: l.itemId, qty: l.qty, modifierIds: l.modifierIds, note: l.note || undefined })) }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error ?? 'Could not place the order. Please try again.')
      onPlaced(data.trackingToken)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return <div className="mb-sheet-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="mb-sheet mbo-cart" role="dialog" aria-modal="true" aria-labelledby="mbo-cart-title">
      <div className="mbo-cart-head">
        <div><span className="mb-sheet-category">Table {table.name}</span><h2 id="mbo-cart-title">Your order</h2></div>
        <button type="button" className="mb-sheet-close" aria-label="Close" onClick={onClose}><CloseIcon /></button>
      </div>
      <div className="mb-sheet-body">
        <ul className="mbo-lines">
          {cart.map((l) => <li key={l.key}>
            <div>
              <strong>{l.name}</strong>
              {l.modifierNames.length > 0 && <small>{l.modifierNames.join(' · ')}</small>}
              {l.note && <small>“{l.note}”</small>}
              <span>{money(l.unit * l.qty)}</span>
            </div>
            <div className="mbo-stepper small">
              <button type="button" aria-label="Less" onClick={() => change(l.key, -1)}><MinusIcon /></button>
              <b>{l.qty}</b>
              <button type="button" aria-label="More" onClick={() => change(l.key, 1)}><PlusIcon /></button>
            </div>
          </li>)}
        </ul>
        {table.allowTakeaway && <div className="mbo-seg" role="radiogroup" aria-label="Order type">
          <button type="button" className={type === 'dine_in' ? 'is-on' : ''} onClick={() => setType('dine_in')}>Eat here</button>
          <button type="button" className={type === 'takeaway' ? 'is-on' : ''} onClick={() => setType('takeaway')}>Take away</button>
        </div>}
        <div className="mbo-fields">
          <label className="mbo-note"><span>Your name{table.requireName ? '' : ' (optional)'}</span><input value={name} maxLength={60} autoComplete="name" onChange={(e) => setName(e.target.value)} /></label>
          {table.crm && <label className="mbo-note"><span>Phone for loyalty points (optional)</span><input value={phone} inputMode="tel" maxLength={20} autoComplete="tel" onChange={(e) => setPhone(e.target.value)} /></label>}
          <label className="mbo-note"><span>Note (optional)</span><input value={note} maxLength={300} placeholder="Anything we should know?" onChange={(e) => setNote(e.target.value)} /></label>
        </div>
        <div className="mb-sheet-price"><span>Total</span><strong className="mbo-total">{money(total)}</strong></div>
        <small className="mb-sheet-note">Taxes are added on your bill. You pay at the counter or to our staff.</small>
        {error && <p className="mbo-error">{error}</p>}
        <button type="button" className="mbo-primary big" disabled={busy || !cart.length} onClick={() => void place()}>{busy ? 'Sending to kitchen…' : `Place order · ${money(total)}`}</button>
      </div>
    </section>
  </div>
}
