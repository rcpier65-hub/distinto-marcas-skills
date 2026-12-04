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

Verificación de publicación pendiente de registrar al terminar.
