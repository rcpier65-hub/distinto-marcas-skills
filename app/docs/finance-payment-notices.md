# Avisos privados de pago

## Correo corporativo · 5 de diciembre de 2026

Producción `e88dffb` (commit `e88dffb4`), sobre `6aa9049` y los registros de activación. Imagen `distinto-agencia:finance-notices-e88dffb`, SHA `06b9ba213d61dc374317a22f0cdbbe0e194a6ec8ced23ddaaa07168eb470eb7d`. Build local y overlay del runtime anterior; compose/app.env y las tres redes conservados. Respaldo `distinto-agencia:before-finance-notices-e88dffb`.

`payment-notice-email.ts` genera HTML compatible con correo mediante tablas y estilos inline, texto alternativo y MIME related. Usa el logo real `public/brand/logo-h-color-tight.png` embebido CID, sin imágenes remotas ni píxeles. PNG/JPEG aparecen dentro del mensaje; WebP se convierte a PNG para visualizarlo, preservando el original. PDF o imagen no decodificable siguen adjuntos. El archivo original siempre se puede descargar. El texto del usuario se escapa; no acepta HTML arbitrario. Fallo de preparación anterior al SMTP permite reintento seguro.

Vista previa privada `GET /api/finanzas/avisos/[id]?vista=1`, con las mismas autorizaciones de Finanzas, no-store, iframe sandbox y CSP sin scripts ni conexiones externas. Se embeben las imágenes solo en la respuesta autenticada, sin enlaces públicos. Esta vista usa el diseño vigente; no reconstruye el HTML histórico de mensajes enviados con una plantilla anterior.

Build/TypeScript/lint y pruebas de validación, MIME, escape, originales intactos, WebP, PDF y transporte simulado aprobados. Chrome móvil/escritorio y API en candidato; panel, preview y bloqueo del equipo revalidados en producción. Scripts `test-payment-notice-email.cjs`, `test-payment-notices.cjs`, `test-payment-notices-live.cjs` y `test-payment-notices-ui.cjs`. Evidencia local en `output/finance-notices-dic05/corporate/` del workspace principal.

Nueva muestra autorizada a `rcpier65@gmail.com`: aviso `7aa2e046-978f-4061-a334-481fa31d877c`, asunto «Pago realizado · PRUEBA de diseño corporativo», aceptado por Google en un solo intento el 5-dic a las 19:32 Lima. Claramente de demostración, sin movimientos/RH modificados. El logo y la captura forman parte del mensaje HTML. La cuenta team no encontró el Message-ID ni el asunto en Enviados; no se accedió al Gmail privado de Pedro para afirmar entrega o lectura.

La imagen del remitente en Gmail es independiente del HTML. No se modificó ni se afirma resuelta: el grupo privado no es un usuario con foto de cuenta, no hay BIMI en el DNS y DMARC está en p=none. Google requiere VMC/CMC y una política DMARC compatible para BIMI (https://knowledge.workspace.google.com/admin/security/set-up-bimi). No se contrataron certificados/licencias ni se cambió DNS o políticas del dominio. Mantener la restricción de Pedro de no añadir pagos.

`/finanzas?seccion=avisos`, botón «Avisos de pago». Pedro y Nayeli (finance_access + permiso efectivo) preparan un correo con imagen/PDF hasta 8 MB, un destinatario, asunto y mensaje. Preparar guarda un borrador inmutable; la revisión incluye descarga y confirmación explícita antes de enviar. Historial paginado privado, con autor, destinatario, mensaje, archivo y estado. No modifica finance_movements, finance_charges ni RH.

API `/api/finanzas/avisos`, `/api/finanzas/avisos/[id]`: sesión activa y autorización financiera, origen validado al escribir, respuestas sin caché. Tabla aditiva privada `finance_payment_notices`, RLS y permisos anon/authenticated revocados. Archivos en bytea, nombre generado y tipo verificado por firma; descarga autenticada, attachment, nosniff y CSP. Ningún enlace público.

Envío exclusivo con `FINANCE_MAIL_RELAY_ENABLED=1`, `smtp-relay.gmail.com:587`, STARTTLS obligatorio con validación de certificado. Remitente, envelope y reply-to fijos `finanzas@distintostudio.com`. Autorización del relay por IP del VPS en Google Admin. Nunca utiliza SMTP_USER/SMTP_PASS, Gmail API, CC/BCC ni la bandeja de team. No crea un usuario/licencia Workspace. El historial de aplicación es privado, pero los superadministradores de Workspace conservan las facultades de auditoría/configuración de Google.

Sin flag el flujo guarda borradores y bloquea el envío. Google Admin debe autorizar la IP exacta del VPS, aceptar únicamente direcciones de los dominios y exigir TLS. Revisar también reglas de enrutamiento/almacenamiento antes de habilitar; no activar si se copian mensajes al buzón compartido. La dirección receptora finanzas es un grupo privado que entrega a Pedro.

Idempotencia: hash del destinatario/asunto/mensaje/archivo, reserva atómica antes del SMTP, máximo tres intentos explícitos y 100 borradores en 24 horas. Rechazo SMTP definitivo permite reintentar; timeout DATA o interrupción después de aceptar queda por verificar. Nunca reenvía automáticamente. `sent` significa aceptado por Google, no lectura ni entrega garantizada; rebotes llegan a finanzas. Dos peticiones concurrentes reclaman un solo envío.

Pruebas: `node scripts/test-payment-notices.cjs` usa transporte simulado sin red. Live/UI usan exclusivamente cuentas y archivos QA; no iniciar sesión como personal real ni enviar avisos de pagos reales para comprobar el módulo.

## Publicación verificada · 5 de diciembre de 2026

Producción `/api/version = 6aa9049`, sobre `60cb7d0` y sus dos commits de documentación/pruebas. Rama `codex/finanzas-avisos-privados`. Imagen `distinto-agencia:finance-notices-6aa9049`, sha256 `bad87b92688967d3c30386f8736c3e1a7aa3f567a58a19055b04b2c8c106452f`. Fuente, runtime y scripts de reversión en `/docker/distinto-agencia/finance-notices-6aa9049`; respaldo `distinto-agencia:before-finance-notices-6aa9049`. Compilación local, sin compilar Next en el VPS. Compose/app.env conservados por hash; tres redes conservadas.

Build, TypeScript, lint, prueba del envío con transporte simulado y API real aprobados. Chrome a 390×844 y 1440×1000: adjuntar, preparar, revisar, descargar archivo idéntico, recargar historial y bloqueo de equipo. Producción verificada: panel, API, descarga privada, assets y acceso anónimo/equipo bloqueados. Datos QA exclusivamente; sin movimientos, cambios de RH ni correos enviados. Scripts `test-payment-notices-live.cjs` y `test-payment-notices-ui.cjs`.

Inicialmente se publicó con envío desactivado mientras se esperaba autorización. Este estado queda sustituido por la activación siguiente.

## Activación y muestra autorizada · 5 de diciembre de 2026

Pedro pidió expresamente enviar una muestra a `rcpier65@gmail.com`. Se guardó en Google Admin la regla «Finanzas Distinto · VPS privado · TLS» (ID `6bb8c`): IP única `2.25.198.241`, solo remitentes de los dominios y TLS obligatorio. Se verificó el estado habilitado. El almacenamiento completo de correo sigue desactivado y no hay copia saliente hacia team. El contenedor usa IPv4; el host puede elegir IPv6 y por esa dirección el relay rechaza correctamente la petición. No se amplió la regla a IPv6.

`FINANCE_MAIL_RELAY_ENABLED=1` está ahora en app.env (600), con respaldo `app.env.before-finance-relay-*`. Se recreó únicamente la app, manteniendo versión `6aa9049`. Se verificó aceptación SMTP del remitente/destinatario antes del envío. Las funciones prepareNotice/sendNotice de la fuente exacta de producción enviaron una sola muestra, sin abrir sesión como otro usuario ni modificar movimientos o RH.

Aviso `65602787-c810-4ee1-aab2-9649dcbad56f`, remitente `finanzas@distintostudio.com`, destinatario autorizado `rcpier65@gmail.com`, asunto «Pago realizado · PRUEBA de Finanzas Distinto». Estado `sent`, un intento, aceptado por Google el 5-dic a las 19:19 Lima. Adjunto PNG de 58 629 bytes rotulado «DEMOSTRACIÓN · SIN VALOR DE COMPROBANTE», importe de ejemplo S/100, sin datos bancarios ni transferencia real. La muestra permanece en el historial privado de Pedro. El buzón team conectado no encontró el Message-ID ni el asunto/remitente de la muestra, incluyendo Enviados. No se accedió al Gmail privado del destinatario: aceptación SMTP verificada, lectura o llegada a su bandeja personal no observadas.
