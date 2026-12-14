# Banners de Diseño conectados al chat — 14 diciembre 2026

## Flujo

En Diseño → Nueva tarea → Banner se elige Web, Portada de Facebook o una categoría
creada con +. Cada categoría tiene destino web/Facebook/otro. Se indica marca y
cantidad (1–20); una tarea contiene las piezas Banner 1, Banner 2, etc. No crea
publicaciones en la grilla social ni cambia las fechas de otros contenidos.

En el detalle, cada pieza tiene archivo directo de Drive y «Listo para usar».
El cambio de archivo desmarca Listo; se guarda explícitamente. La tarea conserva
su responsable, plazos y estado de trabajo existentes. El tablero cuenta piezas
listas y el historial de publicación de cada versión aparece en su detalle.
«Organizar esta tarea como banners» permite reutilizar una tarea anterior sin
entregables sociales ni fecha de publicación. Su configuración es inmutable para
no perder enlaces o cambiar el orden de piezas ya publicadas.

En IA · Imágenes web, «Tareas de Diseño» muestra solo tareas web de la marca
conectada (actualmente JDH Outdoor). Se elige la tarea y Banner N; el servidor
resuelve Portada de Inicio N y el archivo guardado en Diseño. Piezas pendientes
no se pueden publicar; posiciones inexistentes o ambiguas se rechazan. No se
asignan fotos de productos ni otras secciones por coincidencia parcial.
La vista previa y Publicar imagen/Restaurar anterior mantienen el flujo existente.
«Otra foto» conserva el reemplazo manual de productos y otras imágenes.

Facebook y otras categorías organizan entregables; esta integración no publica
portadas de Facebook. Otras marcas pueden crear tareas Banner, pero no obtienen
acceso a JDH ni una conexión web nueva. El flujo preciso de tarea/pieza funciona
sin inferencia de Claude. Los límites de Drive privado y del chat libre siguen
los descritos en `ailyn-imagenes-jdh.md`.

## Implementación y permisos

Migración `20261214190000_diseno_banners.sql`: categorías, configuración por tarea,
piezas numeradas y asociación/snapshot de versión en `web_image_requests`.
Tablas privadas con RLS; acceso solo por servidor. No convierte tareas antiguas
ni modifica archivos o permisos de Drive.

`/api/diseno/banners` requiere sesión, miembro activo, acceso a Diseño y marca
principal autorizada. No usa marcas secundarias para ampliar acceso. POST exige
origen y esquema estricto. Los enlaces son archivos Drive, no carpetas. Guardado
optimista por versión evita sobrescribir cambios concurrentes. El chat conserva
su asignación específica a JDH y vuelve a comprobar pertenencia, estado Listo y
versión antes de escribir en WordPress. Un preview obsoleto exige prepararlo otra
vez. La asociación permanece en el historial, incluido nombre, orden y versión.

## Verificación

Base de producción comprobada: `ea662b7b`; código funcional `6edae5d7`, rama
`codex/banners-diseno-chat`. Compilación Next.js/TypeScript, pruebas puras y lint
nuevo aprobados. Los cinco errores y once advertencias de lint de las vistas
existentes coinciden con la base; no se introdujeron errores adicionales.

API en candidato privado con cuentas de QA: cantidades, orden, configuración
idempotente, protección de cantidad, categorías duplicadas, separación de marcas,
rechazo de origen externo, piezas pendientes, versión obsoleta, Drive guardado y
Banner 2 → Inicio 2. El chat excluye Facebook y tareas de otra marca.
Publicación/restauración real comprobada únicamente en un producto temporal en
borrador, conservando nombre, precio y estado. No se cambió ninguna portada pública
ni se inició sesión como Ailyn. El archivo compartido original de Drive se conserva.

Prueba pura: `node --experimental-strip-types scripts/test-web-images.mjs`.
Evidencia visual: `output/banners-diseno-dic14/` en la carpeta principal de trabajo.

Publicado en Hostinger: `/api/version = 6edae5d7`. El alias seguía en `ea662b7b`
justo antes de promover el candidato probado; se recreó solo `app`, sin eliminar
otros servicios. Fuente archivada en `/docker/distinto-agencia/releases/6edae5d7`
y retorno disponible como `distinto-agencia:before-banners-ea662b7b`.

Navegador con cuentas temporales: creación de categoría con +, nueva tarea de
3 piezas, archivo listo, preparación/cancelación vinculada y desktop/móvil sin
desborde ni errores de página. En producción se comprobaron el selector, las tres
piezas, el enlace a la tarea y las APIs. Limpieza comprobada de tareas, piezas,
categorías, usuarios, permisos temporales, previews, solicitudes, producto borrador
y medio de WordPress; el archivo original de Drive quedó intacto.
