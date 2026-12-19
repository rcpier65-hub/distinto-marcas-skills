// app/app/settings/_components/llaves-acceso.tsx
//
// LLAVES DE ACCESO (dst_live_) desde Settings (Pedro, 17-dic-2026: «quiero entrar a la app, ir a configuraciones y
// sacarlo de ahí»). Antes solo se creaban por la API (/api/v1/device-keys), sin pantalla. Sirven para que otro
// sistema use Distinto con los permisos de quien la crea (p. ej. Oral Beauty pide las métricas de sus anuncios a
// /api/v1/anuncios/metricas). La llave completa se ve UNA sola vez, al crearla; después solo su comienzo.
'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

type Llave = { id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; revoked: boolean; scopes: string[] }

const fecha = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' }) : '—')

export function LlavesAcceso() {
  const [llaves, setLlaves] = useState<Llave[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [nombre, setNombre] = useState('')
  const [nueva, setNueva] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const cargar = useCallback(async () => {
    const r = await fetch('/api/v1/device-keys', { cache: 'no-store' })
    const j = await r.json().catch(() => null)
    if (!r.ok || !j?.ok) { setError(j?.error ?? 'No se pudieron cargar las llaves'); setLlaves([]); return }
    setError(null)
    setLlaves(j.keys as Llave[])
  }, [])

  useEffect(() => { void cargar() }, [cargar])

  async function crear() {
    const n = nombre.trim()
    if (!n) { toast.error('Ponle un nombre: para qué sistema es'); return }
    setOcupado(true)
    const r = await fetch('/api/v1/device-keys', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: n }) })
    const j = await r.json().catch(() => null)
    setOcupado(false)
    if (!r.ok || !j?.ok || !j.key?.token) { toast.error(j?.error ?? 'No se pudo crear la llave'); return }
    setNueva(String(j.key.token))
    setNombre('')
    void cargar()
  }

  async function revocar(l: Llave) {
    if (!window.confirm(`¿Revocar la llave «${l.name}»? El sistema que la usa deja de funcionar con Distinto.`)) return
    const r = await fetch(`/api/v1/device-keys/${l.id}`, { method: 'DELETE' })
    const j = await r.json().catch(() => null)
    if (!r.ok || j?.ok === false) { toast.error(j?.error ?? 'No se pudo revocar'); return }
    toast.success('Llave revocada')
    void cargar()
  }

  async function copiar() {
    if (!nueva) return
    try { await navigator.clipboard.writeText(nueva); toast.success('Llave copiada') } catch { toast.error('No se pudo copiar: selecciónala y cópiala') }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Llaves de acceso</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Para que otro sistema use Distinto con tus permisos (por ejemplo, Oral Beauty para traer las métricas de sus anuncios).
          La llave completa se muestra una sola vez.
        </p>

        <div className="flex flex-wrap gap-2">
          <input
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Nombre, p. ej. Oral Beauty · métricas de anuncios"
            maxLength={80}
            className="flex-1 min-w-[240px] rounded-md border px-3 py-2"
          />
          <button type="button" onClick={crear} disabled={ocupado} className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-60">
            {ocupado ? 'Creando…' : 'Crear llave'}
          </button>
        </div>

        {nueva && (
          <div className="rounded-md border border-amber-400 bg-amber-50 p-3 dark:bg-amber-950/30">
            <p className="font-medium">Copia esta llave ahora: no se vuelve a mostrar.</p>
            <code className="mt-2 block break-all font-mono text-xs">{nueva}</code>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={copiar} className="rounded-md border px-3 py-1.5">Copiar</button>
              <button type="button" onClick={() => setNueva(null)} className="rounded-md border px-3 py-1.5">Listo, ya la copié</button>
            </div>
          </div>
        )}

        {error && <p className="text-red-600">{error}</p>}
        {llaves === null ? (
          <p className="text-muted-foreground">Cargando…</p>
        ) : llaves.length === 0 ? (
          <p className="text-muted-foreground">Todavía no tienes llaves.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {llaves.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div>
                  <div className="font-medium">{l.name} {l.revoked && <span className="text-xs text-red-600">· revocada</span>}</div>
                  <div className="text-xs text-muted-foreground">
                    <code className="font-mono">{l.prefix}…</code> · creada {fecha(l.created_at)} · último uso {fecha(l.last_used_at)}
                  </div>
                </div>
                {!l.revoked && (
                  <button type="button" onClick={() => revocar(l)} className="rounded-md border px-3 py-1.5 text-red-600">Revocar</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
