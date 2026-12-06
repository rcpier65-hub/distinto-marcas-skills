# Avisos privados de pago

`/finanzas?seccion=avisos`, botón «Avisos de pago». Pedro y Nayeli (finance_access + permiso efectivo) preparan un correo con imagen/PDF hasta 8 MB, un destinatario, asunto y mensaje. Preparar guarda un borrador inmutable; la revisión incluye descarga y confirmación explícita antes de enviar. Historial paginado privado, con autor, destinatario, mensaje, archivo y estado. No modifica finance_movements, finance_charges ni RH.

API `/api/finanzas/avisos`, `/api/finanzas/avisos/[id]`: sesión activa y autorización financiera, origen validado al escribir, respuestas sin caché. Tabla aditiva privada `finance_payment_notices`, RLS y permisos anon/authenticated revocados. Archivos en bytea, nombre generado y tipo verificado por firma; descarga autenticada, attachment, nosniff y CSP. Ningún enlace público.

Envío exclusivo con `FINANCE_MAIL_RELAY_ENABLED=1`, `smtp-relay.gmail.com:587`, STARTTLS obligatorio con validación de certificado. Remitente, envelope y reply-to fijos `finanzas@distintostudio.com`. Autorización del relay por IP del VPS en Google Admin. Nunca utiliza SMTP_USER/SMTP_PASS, Gmail API, CC/BCC ni la bandeja de team. No crea un usuario/licencia Workspace. El historial de aplicación es privado, pero los superadministradores de Workspace conservan las facultades de auditoría/configuración de Google.

Sin flag el flujo guarda borradores y bloquea el envío. Google Admin debe autorizar la IP exacta del VPS, aceptar únicamente direcciones de los dominios y exigir TLS. Revisar también reglas de enrutamiento/almacenamiento antes de habilitar; no activar si se copian mensajes al buzón compartido. La dirección receptora finanzas es un grupo privado que entrega a Pedro.

Idempotencia: hash del destinatario/asunto/mensaje/archivo, reserva atómica antes del SMTP, máximo tres intentos explícitos y 100 borradores en 24 horas. Rechazo SMTP definitivo permite reintentar; timeout DATA o interrupción después de aceptar queda por verificar. Nunca reenvía automáticamente. `sent` significa aceptado por Google, no lectura ni entrega garantizada; rebotes llegan a finanzas. Dos peticiones concurrentes reclaman un solo envío.

Pruebas: `node scripts/test-payment-notices.cjs` usa transporte simulado sin red. Live/UI usan exclusivamente cuentas y archivos QA; no iniciar sesión como personal real ni enviar avisos de pagos reales para comprobar el módulo.

## Publicación verificada · 5 de diciembre de 2026

Producción `/api/version = 6aa9049`, sobre `60cb7d0` y sus dos commits de documentación/pruebas. Rama `codex/finanzas-avisos-privados`. Imagen `distinto-agencia:finance-notices-6aa9049`, sha256 `bad87b92688967d3c30386f8736c3e1a7aa3f567a58a19055b04b2c8c106452f`. Fuente, runtime y scripts de reversión en `/docker/distinto-agencia/finance-notices-6aa9049`; respaldo `distinto-agencia:before-finance-notices-6aa9049`. Compilación local, sin compilar Next en el VPS. Compose/app.env conservados por hash; tres redes conservadas.

Build, TypeScript, lint, prueba del envío con transporte simulado y API real aprobados. Chrome a 390×844 y 1440×1000: adjuntar, preparar, revisar, descargar archivo idéntico, recargar historial y bloqueo de equipo. Producción verificada: panel, API, descarga privada, assets y acceso anónimo/equipo bloqueados. Datos QA exclusivamente; sin movimientos, cambios de RH ni correos enviados. Scripts `test-payment-notices-live.cjs` y `test-payment-notices-ui.cjs`.

**Envío NO activado**: `FINANCE_MAIL_RELAY_ENABLED` ausente en producción. La sección permite preparar borradores y muestra pendiente de activar. En Chrome se dejó el formulario del relay preparado, SIN GUARDAR: IP única `2.25.198.241`, remitentes solo de los dominios, TLS obligatorio. Se pidió a Pedro autorización para habilitar ese permiso de envío y, por separado, para una prueba sin datos reales a `rcpier65@gmail.com`; respuestas pendientes. No activar ni enviar hasta recibirlas. La configuración Google de «Almacenamiento de correo completo» se revisó y está desactivada; no había regla de copia saliente al buzón team. No se ha verificado entrega real ni carpeta Enviados con un correo real.
