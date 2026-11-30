import { NextResponse } from 'next/server'
import { getClienteActual } from '@/lib/cliente/get-cliente'
import { getUser } from '@/lib/auth/get-user'
import { getCurrentMemberPermisos } from '@/lib/team/permisos-helper'
import { calendarAccess } from '@/lib/calendario/access'
import { cargarReunionesInicio } from '@/lib/inicio/cargar-reuniones'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }
export async function GET() {
  if (!await getUser()) return NextResponse.json({ error: 'Inicia sesión.' }, { status: 401, headers })
  if (await getClienteActual()) return NextResponse.json({ error: 'Sin acceso al calendario.' }, { status: 403, headers })
  const p = await getCurrentMemberPermisos()
  const access = calendarAccess(p ? { activo: p.member.activo, rolBase: p.member.rol_base, permisos: p.permisos } : null)
  if (!access.view) return NextResponse.json({ error: 'Sin acceso al calendario.' }, { status: 403, headers })
  try { return NextResponse.json(await cargarReunionesInicio(p), { headers }) }
  catch { return NextResponse.json({ error: 'No se pudieron actualizar las reuniones.' }, { status: 503, headers }) }
}
