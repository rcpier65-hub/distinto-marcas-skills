# RH dentro de Registrar pago — 6 de diciembre de 2026

Publicado en `https://app.distintostudio.com`, versión `07d5395`, sobre
`6594fcd` (conserva datos bancarios, correo privado y avisos de Finanzas).

El formulario de pago a integrantes ahora incluye **RH del pago**. Muestra el
recibo ya vinculado con número, periodo, importe, estado y descarga privada.
Si falta, permite vincular uno existente compatible o adjuntar un PDF/imagen.
Los recibos observados conservan su historial. Adjuntar no registra un movimiento
ni cambia el estado a pagado. El importe escrito en el formulario se conserva.

La consulta `GET /api/finanzas/documentos?payment=<uuid>` exige acceso a Finanzas
y devuelve únicamente recibos vinculados o candidatos del mismo integrante,
moneda e importe. `POST` admite `for_charge_id` solo para Finanzas: el servidor
deriva el integrante desde la obligación, valida importe/moneda y registra al
administrador real en `finance_audit` (`uploadReceiptForMember`). No usa sesiones
del equipo ni acepta un propietario arbitrario. La carga propia permanece intacta.

Sin migraciones ni cambios de dependencias. Compilación local, TypeScript y lint
afectado aprobados. Candidato privado con SMTP desactivado. Guardas de versión e
imagen antes de publicar; hashes de compose/app.env sin cambios. Respaldo:
`distinto-agencia:before-rh-en-pago-07d5395`.

Pruebas con usuarios ficticios: acceso individual, CSRF, aislamiento, lectura
privada, importe incorrecto, atribución al integrante y auditoría al administrador,
duplicados y dos subidas simultáneas, carga propia, vinculación, persistencia,
Enter sin enviar el pago, formulario móvil 390×844 y escritorio 1440×1000.
Se comprobó cero movimientos de prueba registrados. Scripts:
`scripts/test-payment-profile-live.cjs`, `scripts/test-payment-receipt-live.cjs`
y `scripts/test-payment-receipt-ui.cjs` (los dos últimos dependen del fixture privado
del primero). Limpiar recibos/obligaciones/requests antes del fixture de usuarios.

Producción verificada en navegador con usuario administrativo temporal: el RH real
de Ailyn para diciembre aparece en su formulario de pago. Comprobación solo lectura;
no se entró a su cuenta, no se alteró su RH ni se registró su pago. Evidencias locales
en `output/rh-en-pago-dic06/`. Consultar `/api/version` antes del siguiente cambio.
