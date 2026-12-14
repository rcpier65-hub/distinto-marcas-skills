# Orden por fecha en Diseño — 14 diciembre 2026

Cada cabecera de Kanban tiene una flecha que alterna ascendente/descendente para
esa columna. El criterio coincide con el filtro de fechas existente: fecha de
diseño, en su defecto entrega y luego publicación. Sin fecha siempre al final;
empates conservan su orden. No cambia fechas, responsables, estados ni tareas.

La preferencia de cada columna se guarda junto a los filtros existentes en
sessionStorage. Se recupera al entrar/salir de una tarea, cambiar Tabla/Kanban o
recargar la misma pestaña. El botón tiene nombre accesible, foco y tooltip con
el criterio; funciona también en el Kanban móvil. Tabla conserva sus controles.

Código funcional `81344e6c` (orden `5479e2ce` y ajuste móvil), rama `codex/diseno-orden-fechas`, base verificada
`6edae5d7` con las mejoras de banners, chat y el resto de producción. Un único
componente modificado, sin migraciones ni dependencias nuevas. Build Next.js y
TypeScript aprobados. Lint conserva los tres errores y diez avisos previos del
componente; no se añadieron errores.

La revisión visual detectó que una columna móvil de 390 px se ampliaba a 466 px
por el ancho mínimo del contenido. Se usa minmax(0, 1fr) y min-width: 0 para
conservar la flecha dentro de la pantalla.

Producción Hostinger publicada: `/api/version = 81344e6c`; se volvió a comprobar
la base `6edae5d7` antes del reemplazo. Fuente completa en
`/docker/distinto-agencia/releases/81344e6c`; SHA-256 del componente coincide con
Git. Retorno: `distinto-agencia:before-sort-6edae5d7`. Solo se recreó `app`.

Navegador real en candidato y producción: seis flechas, 458 tareas con fechas
en ambos sentidos y mismas cantidades, columnas independientes, teclado Enter,
recarga y cambio Tabla/Kanban. Verificación móvil a 390 px: flecha completamente
dentro del viewport y operativa. Sin errores de página. No se crearon ni
modificaron tareas; se usó una cuenta temporal de QA, no la de Ailyn.
Capturas locales en `output/diseno-orden-dic14/` de la carpeta principal.
