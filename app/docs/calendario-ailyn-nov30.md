# Reuniones visibles en Inicio y Calendario — 30 noviembre 2026

Producción `f29b2fa77f843582be6642389fc3400196702539`, basada en
`32ce238` (solo documentación posterior a la producción `e5d4486`). Rama
`codex/ailyn-reuniones-nov30`, checkout independiente `ailyn-calendario-work`.

## Diagnóstico

- Ailyn está activa, con acceso/edición al Calendario y sin restricción de marcas.
  No se modificaron sus permisos, contraseña ni sesiones.
- JDH Outdoor tiene la reunión `0abe335b-0749-49b9-a114-cce5f5ca2720`, agendada
  el 30-nov-2026 a las 16:00 Lima. Se confirmó por lectura de la base vigente del VPS.
- Inicio consultaba únicamente `publicaciones.reunion_hora`; no incluía la
  agenda real de `marca_reuniones` y Google Calendar. El calendario completo sí
  usa esa agenda, pero filtros persistidos pueden ocultar sus reuniones sin aviso.
- Pedro rechazó abrir una sesión temporal de Ailyn. No se ejecutó la creación
  de sesiones de diagnóstico. No se comprobó su navegador ni su cookie real;
  la hipótesis de un filtro específico de Ailyn no se presenta como confirmada.

## Corrección

- Inicio carga la agenda de los siguientes 30 días en paralelo al resto de datos,
  respetando la capacidad de Calendario y las marcas permitidas. Conserva las
  reuniones históricas de publicaciones. Ordena y muestra hasta seis reuniones.
- Cada reunión abre su día con el tipo Reunión visible. La consulta explícita
  remonta el calendario incluso si se sigue dentro del mismo rango.
- El calendario avisa cuántas reuniones ocultan los filtros y permite mostrar
  todas con un clic, conservando las demás preferencias de tipos.
- El selector incluye todas las marcas autorizadas, aunque no tengan actividad
  en ese rango. Una marca que ya no está disponible no deja un filtro invisible.
- Los errores al leer reuniones se muestran, sin afirmar que no hay reuniones.
  La deduplicación Google, fechas, cancelaciones y restricciones se conservan.

## Validación y publicación

- `node scripts/test-inicio-reuniones.mjs`: cargador real con proveedores
  simulados, registro JDH, zona Lima, deduplicación, legado, error de lectura,
  permisos activos/inactivos y enlaces/filtros.
- `node scripts/test-brand-calendar.mjs`: regresión de calendario, aislamiento,
  paginación, meses y fallos Google. Ambas pruebas aprobadas.
- Lint afectado sin errores; queda un warning anterior de `Search` no usado.
- Next 16.2.6 `next build --webpack`, TypeScript y generación de páginas aprobados.
- Candidato privado y dominio publicado: versión, login, redirección anónima de
  Inicio/Calendario, API 401 y bundles nuevos verificados. No se probaron vistas
  autenticadas de usuarios reales ni el dispositivo físico de Ailyn.
- Overlay `.next` compilado localmente sobre la imagen Linux vigente. Imagen
  `distinto-agencia:ailyn-f29b2fa`, alias `distinto-agencia:prod`. Retorno:
  `distinto-agencia:before-ailyn-e5d4486`. Compose y `app.env` conservan sus SHA-256.
  Se verificó `e5d4486` inmediatamente antes de publicar; el candidato fue retirado.
- No hubo migraciones, cambios de reuniones, correos enviados ni otras apps modificadas.

Volver a consultar `/api/version` antes de continuar; no desplegar una rama anterior.
