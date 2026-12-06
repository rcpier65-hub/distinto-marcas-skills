# Comprobante de transferencia y correo desde el pago

Publicado el 6 de diciembre de 2026 en `https://app.distintostudio.com`.
Versión funcional `b1328c9`, sobre `07d5395`. Conserva la consulta/carga del RH,
cuentas del integrante, correo privado y plantilla corporativa anteriores.

En **Registrar pago** de una obligación de gasto aparece **Comprobante de
transferencia**, con captura/PDF de hasta 8 MB. **Guardar pago y continuar**
registra el abono una vez y abre **Comprobante y correo** con el archivo seleccionado,
importe real de ese abono, fecha, concepto y correo de comprobantes del integrante.
Si el correo está vacío, debe completarse; nunca se sustituye por su correo de acceso.
La revisión corporativa, confirmación de destinatario y botón **Enviar comprobante**
se mantienen. No se envía automáticamente al guardar el abono.

Los gastos con abonos previos también ofrecen **Comprobante y correo** en su fila.
Ese acceso muestra su historial de comprobantes y permite agregar otro sin volver
a descontar dinero. Los abonos parciales creados desde el formulario conservan
su importe individual. La vista general del concepto muestra pagos acumulados.

Migración aditiva aplicada: `20261206180000_comprobantes_vinculados.sql`.
`finance_payment_notices.charge_id` y `.movement_id` son referencias privadas a la
obligación y movimiento existentes; índice por obligación. Se conservan RLS,
privacidad, permisos exclusivos de Finanzas, deduplicación y protección frente a
doble envío. El backend valida que haya pago y que el movimiento corresponda y no
esté anulado. Preparar/enviar un aviso no modifica el libro de movimientos.

Remitente fijo `finanzas@distintostudio.com`, relay TLS independiente del buzón
compartido de team. Sin CC/BCC. Historial y archivos disponibles solo a Finanzas.
No se enviaron correos ni se registraron pagos reales durante esta tarea.

Build local y TypeScript aprobados, lint afectado sin errores/avisos. Pruebas:

- `test-payment-notices.cjs`: validación, MIME, remitente, doble clic y resultados SMTP.
- `test-payment-notice-email.cjs`: logo, adjuntos, escape y vista móvil/escritorio.
- `test-payment-notices-live.cjs`: privacidad, origen, RLS, descarga, deduplicación,
  resultado incierto y envío desactivado en el candidato.
- `test-payment-profile-live.cjs`: perfiles/contactos y fixture temporal propio.
- `test-payment-proof-live.cjs`: impago/ajeno/anulado rechazados, vínculos exactos,
  dos preparaciones simultáneas, verificación de un único abono y un único borrador.
- `test-payment-proof-ui.cjs`: Chrome 390×844 y 1440×1000, adjuntar desde pago,
  continuidad del archivo/correo/importe, preview y recuperación del historial.
  En producción se leyó el borrador QA y se verificó el botón habilitado sin enviarlo.

Pruebas con usuarios, cuenta, obligaciones y abonos ficticios, sin sesiones de
integrantes reales. Evidencias locales en `output/comprobante-correo-dic06/`.
Limpieza: primero `test-payment-proof-live.cjs --cleanup`, después el fixture de
perfiles; contenedor y túnel temporales retirados. Los scripts dependen del fixture
`/tmp/rh-payment-qa.json` creado con `QA_KEEP=1` por el test de perfiles.

Imagen `distinto-agencia:proof-correo-b1328c9`; respaldo
`distinto-agencia:before-proof-correo-b1328c9`. Fuente y scripts en
`/docker/distinto-agencia/proof-correo-b1328c9`. Compose/app.env verificados por hash
sin cambios, tres redes conservadas. Se revalidó versión e imagen antes de publicar.
Los commits posteriores al funcional son pruebas/documentación. Consultar de nuevo
`/api/version` antes del siguiente cambio.
