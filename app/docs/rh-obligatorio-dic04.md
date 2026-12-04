# Aviso obligatorio de RH por pago

Base vigente verificada: `407583e` + documentación `d83f9ae3`. Rama `codex/rh-obligatorio-dic04`, worktree `rh-equipo-work`.

Pedro pidió aviso de pantalla completa para Ailyn, Pieer, Lorena y Erick Paolo. Confirmó como plazo el último día de lunes a viernes anterior a la fecha de pago. Horario civil de Lima; no se configura un calendario de feriados. Fechas de pago existentes: Ailyn 06, Pieer y Lorena 17, Erick cada sábado.

## Comportamiento

- La política referencia la regla financiera y el ID exacto del integrante; no coincide por nombre en cada consulta. Inicio 2026-12-04, sin reclamar noviembre ni meses anteriores.
- Antes del plazo, anuncio completo con fecha y botón Subir RH; Entendido permite continuar por esa sesión. Desde el plazo, la app muestra la pantalla obligatoria sin navegación ni botón para omitirla. Sigue disponible cerrar sesión, abrir/cerrar el formulario y reintentar la comprobación.
- La barrera se monta en el layout del equipo, también al acceder a otra URL interna. Sustituye la interfaz mientras falta el RH; no es un cambio de roles ni una revocación de APIs. No se aplica al portal de clientes, Pedro, Nayeli ni otros integrantes sin política.
- Estado inicial desde servidor y actualización cada 30 s, foco/visibilidad/conexión y subida. La hora del dispositivo, Escape o haber descartado el recordatorio no levantan el bloqueo. Un fallo al comprobar conserva el bloqueo conocido y ofrece reintento.
- Cada RH se vincula a una fecha de pago (`payroll_due`), también en el formulario normal. Valida fecha, mes, importe bruto y moneda contra la regla activa; si existe la obligación correspondiente, la vincula sin generar gastos ni pagos.
- Un RH recibido o revisado satisface su fecha; no espera revisión para dar acceso. Si se rechaza, vuelve a requerir corrección con la nota administrativa. El original se conserva. Cada sábado de Erick requiere un recibo propio; no se reutiliza todo el mes. Fechas vencidas se atienden de la más antigua a la más reciente.
- RH históricos ya vinculados a la obligación correcta se reconocen sin modificarlos; un documento ajeno, de otro importe o de otra fecha no satisface el aviso.
- Subirlo no marca Pagado ni cambia fechas de pago, cuentas o importes. Los pagos siguen calculándose desde los movimientos registrados.

## Datos y pruebas

Migración aditiva `20261204150000_rh_obligatorio.sql`: tabla privada `finance_rh_policies`, columna `finance_documents.payroll_due` e índice único por miembro/fecha para RH vigentes. RLS y revocación de acceso directo para anon/authenticated. No cambia reglas financieras.

Pruebas puras: fines de semana, pagos mensuales/semanales, cambios de año, año bisiesto, fin de regla y pendientes acumulados. UI Chromium con componentes reales/datos simulados: escritorio y móvil, aviso previo, vencimiento, navegación oculta, Escape/recarga, error de subida y desbloqueo. Integración usa exclusivamente usuarios QA temporales, no sesiones reales del equipo.

## Publicación verificada · 4 de diciembre de 2026

Producción `/api/version` = `07021d7`, commit funcional `07021d76` sobre `407583e`. Commit posterior `93659f48` solo corrige el nombre de una variable en el script QA; no cambia la app. Se revalidaron alias e imagen anterior justo antes de promover. Fuente y runtime en `/docker/distinto-agencia/rh-07021d7`; imagen `distinto-agencia:rh-07021d7`; retorno `distinto-agencia:before-rh-07021d7`.

Migración aplicada y exactamente cuatro políticas activas, desde 2026-12-04. Mapeo verificado contra las reglas existentes: Ailyn `c595a828-50ba-48d2-9974-d44d85bc6395`, Erick `09a4fd94-3ad7-4b4e-b73f-bf37fcf0f3bf`, Lorena `cfb44f04-d292-4c6e-8cde-6446b2d19b02`, Pieer `f07dcc46-78a3-4aa0-af86-1f4e8b468988`. Ninguno tenía un RH vigente antes de activar. No se cambiaron reglas, fechas, importes, pagos ni sesiones del equipo.

Build webpack/TypeScript, lint de archivos afectados, tests de plazos y regresión Finanzas/RH aprobados. UI real de componentes en Chromium escritorio y móvil: anuncio completo, aviso previo descartable, bloqueo obligatorio inmune a Escape/recarga/marca de visto, fecha desde servidor, datos conservados ante error y desbloqueo tras subir. Evidencia en `output/rh-obligatorio-dic04/` del workspace. Móvil emulado, no teléfono físico.

Integración en candidato: privacidad, origen, archivo, importes, idempotencia, pago parcial/completo/anulado, obligación propia, regla RH individual, fecha/importe/periodo, siguientes semanas, rechazo y corrección. Solo cuentas QA nuevas, sin iniciar sesión como Ailyn ni otros miembros reales. Limpieza comprobada: cero usuarios/cuentas/reglas QA. No se enviaron correos ni mensajes. Producción pública verificó versión, login, recursos nuevos y continuidad de Inicio. Compose/app.env sin cambios por SHA-256 y tres redes conservadas; candidato retirado.

Para revertir el aviso sin tocar archivos financieros, desactivar las filas correspondientes de `finance_rh_policies` es suficiente. No borrar la columna ni los RH recibidos. Antes de modificar otra vez, consultar `/api/version` y preservar esta base.
