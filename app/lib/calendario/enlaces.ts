/** Solo enlaces HTTPS de Meet; las direcciones se buscan en Maps sin ejecutar URLs arbitrarias. */
export function enlaceMeet(value?: string | null): string | null {
  try {
    const u = new URL(value ?? '')
    return u.protocol === 'https:' && u.hostname === 'meet.google.com' && !u.username && !u.password && u.pathname.length > 1 ? u.href : null
  } catch { return null }
}

export function enlaceUbicacion(value?: string | null): string | null {
  const lugar = value?.trim()
  if (!lugar) return null
  try {
    const u = new URL(lugar)
    const maps = ['maps.app.goo.gl', 'maps.google.com'].includes(u.hostname)
      || (['www.google.com', 'google.com'].includes(u.hostname) && u.pathname.startsWith('/maps'))
      || (u.hostname === 'goo.gl' && u.pathname.startsWith('/maps'))
    if (u.protocol === 'https:' && maps && !u.username && !u.password) return u.href
  } catch { /* Una dirección escrita se busca en Maps. */ }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lugar)}`
}
