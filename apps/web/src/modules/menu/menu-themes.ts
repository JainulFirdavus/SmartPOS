/** Guest menu styles. GRAPHIC is built but hidden for now: while this is false it is left out of the
 *  portal and admin pickers, and a restaurant that already chose it is shown the Classic style.
 *  Set to true to bring it back. */
export const GRAPHIC_THEME_ENABLED = false

export type MenuTheme = 'CLASSIC' | 'AURORA' | 'GRAPHIC'

/** The style the guest menu actually renders for a stored menuTheme value. */
export function resolveMenuTheme(value: unknown): MenuTheme {
  if (value === 'AURORA') return 'AURORA'
  if (value === 'GRAPHIC' && GRAPHIC_THEME_ENABLED) return 'GRAPHIC'
  return 'CLASSIC'
}
