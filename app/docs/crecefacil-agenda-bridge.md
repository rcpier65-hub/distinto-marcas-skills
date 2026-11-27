# Puente de agenda de CreceFácil — 26 noviembre 2026

Pedido de Pedro: agenda propia en `https://app.retozperu.com/agencia/panel.html`, usando el mismo correo conectado al calendario de la agencia. Publicación automática diaria del blog autorizada por separado.

## Cambio en esta app

Producción partía de `f637ac41b91a4d8c9aef6c96e44f5172fd5c4b5c`. Commit funcional publicado: `48eaf49`, rama `codex/crecefacil-agenda-nov26`. No se cambió el calendario original, su configuración, las reuniones existentes ni su OAuth.

`POST /api/integraciones/crecefacil-agenda` verifica HMAC SHA256 con la llave independiente `CF_BOOKING_BRIDGE_SECRET`, fecha con tolerancia 120s, cuerpo máximo 8192 bytes y límite de peticiones. Acepta exclusivamente leer/crear/cancelar eventos con ID `cf` + UUID hexadecimal y etiqueta privada `crecefacilBooking` coincidente. Construye el payload permitido; no acepta URLs de Google arbitrarias. Usa los helpers existentes `google`, `settings` y `daySlots`.

Middleware exceptúa solamente esa ruta exacta de la sesión Supabase: la ruta exige su propia firma. Sin firma devuelve 401. Las credenciales OAuth nunca salen de esta app. Una propuesta anterior de copiarlas a otro servicio fue rechazada por revisión automática; se reemplazó por este acceso limitado.

## Servicio y panel propios

- `/docker/crecefacil-agenda`, contenedor `crecefacil-agenda`, Python stdlib con SQLite persistente.
- Secreto limitado en `secrets/bridge.json`, permisos 600; contiene la llave del puente y firma de slots, sin OAuth.
- API pública en `crecefacil.pe/api/agenda/*`; permisos del panel delegados a `/api/agencia/ajustes` en `app.retozperu.com` usando la sesión existente.
- Panel `https://app.retozperu.com/agencia/agenda.html`, datos propios y enlace Google para reprogramar. Los demás eventos bloquean disponibilidad sin revelar nombres ni contenido.
- El servicio consulta la disponibilidad compartida; ID determinista y registro pendiente protegen reintentos. Actualizaciones de Google se recuperan al sincronizar o al comprobar una reserva.
- Cuenta actual `team@agenciadistinto.com`; duración vigente 60 min en Lima. No fijar esta duración como oferta comercial: procede de la configuración compartida.

## Verificación y despliegue

Build Next webpack y lint de los dos archivos funcionales pasaron. Se reutilizó el runtime Linux de la imagen activa y se reemplazó únicamente `.next`; se conservaron compose, redes supabase/transcriptor y variables previas. Imagen de retorno `distinto-agencia:before-cf-agenda-f637ac4`; imagen nueva `distinto-agencia:cf-agenda-48eaf49`. `/api/version` confirmó `48eaf49`.

Ocho pruebas del servicio cubren firmas/validación, concurrencia, idempotencia, timeout después de crear, disponibilidad fallida, cancelación propia y cambios externos. Prueba real en el VPS: una reunión temporal sin invitados, Meet creado, reintento mismo ID; se canceló y eliminó su fila. Cero datos de prueba remanentes. No se enviaron invitaciones a clientes reales. API privada sin sesión 401; puente sin firma 401. Panel visual autenticado pendiente porque el navegador disponible no tenía sesión de dueño.

Fuentes y guías del sitio en la carpeta hermana `crecefacil-landing/booking-nov26` y `crecefacil-landing/seo-blog-nov26`. Comprobar producción antes de futuros despliegues. No volver a `f637ac4` sin conservar este cambio.
