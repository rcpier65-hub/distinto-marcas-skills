// app/app/settings/_components/whatsapp-qr.tsx
//
// Vincular el WhatsApp con un QR aquí mismo (19/12/2026, Pedro). Por este número salen las grillas a los grupos de
// las marcas y los avisos de la app. El QR se renueva solo; al escanearlo, la tarjeta pasa a «Conectado».
'use client'

import { useEffect, useRef, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { estadoWhatsapp, type EstadoWhatsapp } from '../_whatsapp-qr'

export function WhatsappQr() {
  const [e, setE] = useState<EstadoWhatsapp | null>(null)
  const vivo = useRef(true)

  useEffect(() => {
    vivo.current = true
    let t: ReturnType<typeof setTimeout> | undefined
    const mirar = async () => {
      let r: EstadoWhatsapp
      try { r = await estadoWhatsapp() } catch { r = { ok: false, error: 'No se pudo consultar' } }
      if (!vivo.current) return
      setE(r)
      // Sin conectar: el QR cambia cada ~20 s → mirar cada 5 s. Conectado: cada minuto, por si se cae.
      const pausa = r.ok && r.conectado ? 60000 : 5000
      t = setTimeout(() => { if (document.visibilityState === 'visible') void mirar(); else t = setTimeout(mirar, pausa) }, pausa)
    }
    void mirar()
    return () => { vivo.current = false; if (t) clearTimeout(t) }
  }, [])

  return (
    <Card>
      <CardHeader>
        <CardTitle>📲 WhatsApp de la agencia (QR)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          Por este número salen las grillas a los grupos de las marcas y los avisos de la app.
        </p>
        {!e && <p className="text-muted-foreground">Cargando…</p>}
        {e && !e.ok && <p className="text-destructive">{e.error}</p>}
        {e && e.ok && e.conectado && (
          <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-green-500" />
            <span className="font-medium">Conectado</span>
            {e.telefono && <code className="font-mono text-xs text-muted-foreground">{e.telefono}</code>}
          </div>
        )}
        {e && e.ok && !e.conectado && (
          <div className="flex flex-col items-start gap-3 sm:flex-row">
            <div className="rounded-lg border bg-white p-2">
              {e.qr
                ? <img src={e.qr} alt="Código QR para vincular WhatsApp" width={232} height={232} className="block h-[232px] w-[232px]" />
                : <div className="flex h-[232px] w-[232px] items-center justify-center text-muted-foreground">Preparando el QR…</div>}
            </div>
            <ol className="list-decimal space-y-1 pl-5">
              <li>En tu celular abre <b>WhatsApp</b>.</li>
              <li>Toca <b>⋮</b> (Android) o <b>Configuración</b> (iPhone) › <b>Dispositivos vinculados</b>.</li>
              <li>Toca <b>Vincular un dispositivo</b> y apunta la cámara a este código.</li>
              <li className="text-muted-foreground">El código se renueva solo; al escanearlo, aquí dirá «Conectado».</li>
            </ol>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
