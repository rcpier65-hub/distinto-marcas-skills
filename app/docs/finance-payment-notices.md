# Avisos privados de pago

`/finanzas?seccion=avisos`, botón «Avisos de pago». Pedro y Nayeli (finance_access + permiso efectivo) preparan un correo con imagen/PDF hasta 8 MB, un destinatario, asunto y mensaje. Preparar guarda un borrador inmutable; la revisión incluye descarga y confirmación explícita antes de enviar. Historial paginado privado, con autor, destinatario, mensaje, archivo y estado. No modifica finance_movements, finance_charges ni RH.

API `/api/finanzas/avisos`, `/api/finanzas/avisos/[id]`: sesión activa y autorización financiera, origen validado al escribir, respuestas sin caché. Tabla aditiva privada `finance_payment_notices`, RLS y permisos anon/authenticated revocados. Archivos en bytea, nombre generado y tipo verificado por firma; descarga autenticada, attachment, nosniff y CSP. Ningún enlace público.

Envío exclusivo con `FINANCE_MAIL_RELAY_ENABLED=1`, `smtp-relay.gmail.com:587`, STARTTLS obligatorio con validación de certificado. Remitente, envelope y reply-to fijos `finanzas@distintostudio.com`. Autorización del relay por IP del VPS en Google Admin. Nunca utiliza SMTP_USER/SMTP_PASS, Gmail API, CC/BCC ni la bandeja de team. No crea un usuario/licencia Workspace. El historial de aplicación es privado, pero los superadministradores de Workspace conservan las facultades de auditoría/configuración de Google.

Sin flag el flujo guarda borradores y bloquea el envío. Google Admin debe autorizar la IP exacta del VPS, aceptar únicamente direcciones de los dominios y exigir TLS. Revisar también reglas de enrutamiento/almacenamiento antes de habilitar; no activar si se copian mensajes al buzón compartido. La dirección receptora finanzas es un grupo privado que entrega a Pedro.

Idempotencia: hash del destinatario/asunto/mensaje/archivo, reserva atómica antes del SMTP, máximo tres intentos explícitos y 100 borradores en 24 horas. Rechazo SMTP definitivo permite reintentar; timeout DATA o interrupción después de aceptar queda por verificar. Nunca reenvía automáticamente. `sent` significa aceptado por Google, no lectura ni entrega garantizada; rebotes llegan a finanzas. Dos peticiones concurrentes reclaman un solo envío.

Pruebas: `node scripts/test-payment-notices.cjs` usa transporte simulado sin red. Live/UI usan exclusivamente cuentas y archivos QA; no iniciar sesión como personal real ni enviar avisos de pagos reales para comprobar el módulo.
