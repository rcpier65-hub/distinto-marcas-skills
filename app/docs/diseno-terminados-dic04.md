# Diseños terminados que desaparecían — 4 de diciembre de 2026

Ailyn reportó que los posts de Navidad de Kintu, Distribuidora Fitness y Lámparas San Borja aparecían al enviarlos desde Publicaciones y luego desaparecían del tablero y de los terminados. Los tres originales seguían en `publicaciones`, con estado de diseño `listo`, sello `diseno_terminado_at` y fecha de publicación 24-dic. No tenían enlace de resultado. El código de completar desactivaba `es_tarea_diseno`; además, la lectura excluía publicaciones fechadas con sello terminado.

## Corrección

- Completar conserva la asignación a Diseño. Avanzar en Publicaciones tampoco elimina el historial.
- Lectura compartida en web y APIs: asignación explícita, o sello terminado en estado listo/enviado/archivado para recuperar los históricos. La etapa Diseñar por sí sola no incorpora una publicación al tablero.
- Lecturas paginadas completas y entregables en lotes de 100 IDs para evitar truncamientos y URLs extensas.
- Reabrir limpia el sello y conserva la asignación; archivar sigue siendo visible mediante los filtros existentes. Enviar nuevamente desde Publicaciones limpia archivo y sello.
- El componente conserva cambios optimistas solo mientras correspondan a la versión recibida; un refresco recupera el estado del servidor sin reiniciar los filtros.
- Sin migración ni actualización masiva. Se recuperan los mismos IDs, sin modificar estados, fechas, responsables o enlaces reales.

## Verificación

TypeScript, compilación webpack y lint del servidor pasan. DisenoView conserva tres errores de lint de efectos preexistentes, cotejados contra la base; no se agregan errores nuevos. Regresión de paginación >1,000 y referencias compiladas de Server Actions aprobadas.

`test-diseno-completados.cjs` prueba el candidato con usuario y marca QA propios: completar/enviar, sello estable, avanzar pipeline, guardar enlace final, reabrir, archivar/reactivar, reenviar desde Publicaciones, HTML/API y bloqueo anónimo. Compara todas las columnas de los tres registros reales antes/después, sin cambios.

`test-diseno-completados-ui.cjs` usa exclusivamente la sesión QA: tres títulos visibles, abrir detalle, guardar enlace y recargar, regresar al tablero conservando filtro y diseño, y vista móvil emulada. No se usa ni suplanta la cuenta de Ailyn. Las políticas de RH y permisos existentes se conservan.

## Publicación

Base verificada `07021d7`, imagen Linux `sha256:f0ef2a4716bed57db24547d304850d3a1a5173e7461da014103f40a5a2aada3b`. Runtime candidato `b857291` sobre `a1504bf2` (continuidad RH). Fuentes y compilación: `/docker/distinto-agencia/diseno-b857291`. Se aplica overlay local `.next`, sin cambiar dependencias, secretos, compose ni otras aplicaciones. Imagen `distinto-agencia:diseno-b857291`, retorno `distinto-agencia:before-diseno-b857291`. Consultar `/api/version` para confirmar el despliegue vigente.

Publicación confirmada: `/api/version` = `b857291`. El dominio público devolvió los tres IDs originales en `listo` por API y en el HTML de Diseño. Smoke de login, protección anónima, recursos RH e Inicio aprobado. SHA-256 de compose y app.env idénticos antes/después. La prueba de navegador aprobó guardado del enlace, recarga, regreso con filtro y móvil sin errores de página; se espera la hidratación para interactuar con los formularios.
