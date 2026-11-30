# Inicio personal de Pedro: agenda y tareas

Base de producción verificada: `3432dfba99c64cd70f05559df1a185429df7a6d0`, con documentación posterior `26f13466` conservada. Rama de trabajo `codex/inicio-agenda-tareas-nov30` en `ailyn-calendario-work`.

## Comportamiento

- Pedro ve saludo compacto, próximas reuniones con Meet/ubicación, agenda cronológica de reuniones y grabaciones desde hoy, y sus tareas pendientes.
- Se retiran de su Inicio los botones Iniciar reunión, Accesos de clientes y Ruleta, frase, comentarios, métricas y demás bloques del dashboard anterior. Su preferencia de Inicio no altera permisos. Los otros miembros conservan su Inicio.
- El panel flotante Mis pendientes no se monta para Pedro en ninguna ruta, tanto en móvil como escritorio. La lista de tareas propia queda dentro de Inicio.
- Agenda conserva horarios transcurridos de hoy; no los marca realizados por el mero paso del tiempo. Omite cancelados, publicaciones y diseños. Agrupa por fecha y permite expandir más de ocho eventos. Se apoya en la misma fuente y permisos de calendario, sin crear copias.
- Próximas reuniones y lista comparten un solo refresco privado cada 30 segundos, foco/conexión/visibilidad. Fallos conservan datos previos; no se presenta una agenda vacía como comprobada si la consulta falló.
- El + abre un diálogo accesible que enfoca el campo. Guardar usa `crearTarea` existente con asignación explícita al miembro actual, inserta en `tareas`, muestra el resultado y permite abrir `/tareas?tarea=…`. Ya no crea notas rápidas ni publicaciones.
- Completar usa `completarTarea` existente y sus permisos. La lectura usa `listarTareasFlotantes`, limitada al miembro activo. Se evita doble envío y que un refresco anterior borre el resultado de una escritura. No se elimina nada al completar.
- Las anotaciones antiguas se conservan en un desplegable secundario, sin migrarlas ni duplicarlas. No se cambian usuarios, roles, reuniones, credenciales ni otras aplicaciones del VPS.
- No se consultan los bloques retirados del dashboard de Pedro (reportes, comentarios, hábitos y métricas).

## Validación

- Build de Next y TypeScript; lint de componentes y servicios modificados aprobado. AppShell conserva el error de efecto anterior; el cambio allí es solo la condición del panel flotante.
- `test-inicio-reuniones.mjs`: carga y aislamiento anteriores, zona Lima, deduplicación, orden diario, grabaciones, estado real, enlaces Meet/Maps y preferencia de Pedro.
- `test-clientes-nuevos.mjs` y `test-calendar-access.mjs`: modalidad virtual/presencial y permisos anteriores conservados.
- `test-inicio-personal-ui.cjs`: componentes reales con acciones simuladas, Chrome aislado a 390 y 1280 px. Orden, popup, foco, guardado y persistencia simulados, completar, doble envío, fallo y conservación del borrador, Escape, recuperación del calendario. Sin desborde horizontal ni errores de navegador.
- `test-clientes-nuevos-ui.cjs`: formulario de reuniones y tarjetas anteriores conservados, sin invitaciones reales.
- Capturas revisadas en `output/inicio-agenda-tareas-nov30`: Inicio móvil/escritorio y popup. No se entró en cuentas de Pedro ni de otros miembros; no se crearon tareas de prueba reales.

## Publicación verificada

- Producción Hostinger `/api/version` = `51580dd`, commit `51580dd30c5e7bcf5095933f8cced81bc4aded62` (incluye `8e16f1e0`).
- Se volvió a comprobar versión `3432dfb` e imagen activa justo antes de promover, sin cambios concurrentes. Compilación local y candidato privado sobre las dependencias de la imagen activa, que no cambiaron.
- Imagen `distinto-agencia:inicio-51580dd`, respaldo `distinto-agencia:before-inicio-51580dd`, fuente y build en `/docker/distinto-agencia/inicio-51580dd`.
- Checksums de `docker-compose.yml` y `app.env` idénticos antes/después. No se alteraron otros contenedores ni credenciales.
- Smoke aprobado en candidato y dominio público: versión, login, protección de Inicio/calendario/historial/API, recursos de agenda y tareas servidos. Candidato temporal retirado.
- Revisar nuevamente `/api/version` antes del siguiente trabajo; no asumir esta versión como la última.
