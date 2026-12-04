# RH del equipo y estado del pago

Base comprobada: producción VPS `51580dd`, con documentación `4addd126` conservada. Trabajo aislado en `rh-equipo-work`, rama `codex/rh-equipo-dic04`.

- Todos los miembros activos tienen «Subir RH y mis pagos» en el menú, disponible en escritorio y móvil, y en la búsqueda. La ruta `/mis-recibos` muestra solo sus propios documentos y pagos, incluso para administradores.
- Subida visible en diálogo: archivo privado de hasta 8 MB, número, periodo, bruto, moneda, retención opcional y pago correspondiente opcional. Conserva el archivo y el borrador cuando hay error; bloquea doble envío. Si el guardado fue exitoso pero falla el refresco, lo indica sin pedir volver a subir.
- Revisión del documento (Recibido, Revisado, Requiere corrección) independiente del pago (Por vincular, Pendiente, Parcial, Pagado, Anulado). No se marca pagado por subir ni revisar un RH.
- El estado de pago se calcula desde la obligación vinculada y los movimientos vigentes, incluidos abonos parciales, retenciones acreditadas y abonos previos. Muestra importes y fechas; anular un movimiento restaura el saldo. No expone cuentas bancarias ni saldos al integrante.
- Finanzas → Documentos o `/finanzas?seccion=rh`: Pedro y Nayeli revisan y vinculan al gasto del mismo integrante, moneda e importe. Se puede vincular un pago ya realizado. Si no existe, crean un pendiente expresamente, sin movimiento de dinero; se bloquea crear otro si hay una obligación similar o un acuerdo recurrente vigente.
- «Registrar pago» reutiliza el formulario de Finanzas con cuenta, fecha e importe, controles de saldo, idempotencia y auditoría existentes. No ejecuta transferencias bancarias.
- Consulta de Mis recibos se actualiza cada 30 segundos con página visible y al recuperar foco/conexión. Fallos conservan la última lectura. No envía mensajes ni correos.
- Los RH y la asignación se validan en servidor, con transacciones y bloqueos. Un miembro no puede vincular recibos con pagos ajenos, otra moneda o importe, ni marcar su pago o revisar documentos. Se conservan originales rechazados.
- Usa tablas existentes; no cambia roles, contraseñas, datos financieros reales ni requiere migración.

## Pruebas

`test-rh-model.mjs`: estado pendiente/parcial/completo, crédito/retención, abono previo y anulación.
`test-rh-ui.cjs`: componentes reales con respuestas simuladas, móvil/escritorio, diálogo, errores, doble envío, refresco de pago, historial y acciones de administración.
`test-rh-live.cjs`: candidato VPS, usuarios y registros temporales propios; permisos, privacidad, vinculación, pagos, idempotencia, anulación y limpieza. No usa sesiones de integrantes reales.

Consultar versión vigente antes de publicar. La verificación de publicación se registra al finalizar.

## Publicación verificada · 4 de diciembre de 2026

Producción `/api/version` = `407583e`, commit `407583e8157eacf88c78f0d85c7ee3f52864bb71`. Se confirmó `51580dd` inmediatamente antes de promover. Se preserva la base de Inicio, agenda, Meta y todos los módulos anteriores.

Compilación webpack, TypeScript, lint afectado, modelos de Finanzas/registro rápido/RH y UI Chromium escritorio y móvil aprobados. Capturas `output/rh-equipo-dic04/` en la carpeta compartida; móvil emulado, no dispositivo físico. Integración del candidato aprobada con cuatro cuentas QA propias, verificando aislamiento, acceso activo, descarga privada, Origin, importes, duplicados, revisión, pago parcial/completo, concurrencia idempotente, anulación, conservación de documentos y vinculación sin movimiento bancario. Datos y sesiones QA retirados. No se usaron sesiones del equipo ni se enviaron correos.

Publicación por overlay `.next` compilado localmente sobre la imagen Linux vigente, sin cambios de dependencias. Fuente archivada en `/docker/distinto-agencia/rh-407583e/source-407583e.tar.gz`; runtime en la misma carpeta. Imagen `distinto-agencia:rh-407583e`; retorno `distinto-agencia:before-rh-407583e`. Compose y app.env cotejados por SHA-256 sin cambios; conservadas las tres redes existentes. Candidato retirado. Prueba de salud pública aprobada: versión, login, acceso anónimo bloqueado y recursos RH/Inicio servidos. No hay migración ni cambios financieros reales.
