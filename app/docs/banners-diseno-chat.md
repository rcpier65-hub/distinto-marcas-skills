# Banners de Diseño conectados al chat — 14 diciembre 2026

## Flujo

En Diseño → Nueva tarea → Banner, selecciona la marca y elige Banner web,
Portada de Facebook o una categoría creada con +. En web, JDH muestra su
carrusel actual. En las marcas sin conexión se indica la cantidad manualmente.

- Nuevo banner permite insertar de 1 a 20 piezas consecutivas desde la posición
  elegida. Con tres portadas, la posición 4 añade al final. Con cuatro, la 4
  desplaza la anterior al lugar 5 y la 5 añade al final.
- Reemplazar permite seleccionar Todos o marcar posiciones individuales.
  Elegir 1 y 3 solicita dos archivos, uno para cada número, y conserva el 2.
  Los nombres de los archivos no afectan al orden.

Las piezas se guardan en una sola tarea de Diseño, fuera de la grilla social.

En el detalle, cada pieza tiene archivo directo de Drive y «Listo para usar».
El cambio de archivo desmarca Listo; se guarda explícitamente. La tarea conserva
su responsable, plazos y estado de trabajo existentes. El tablero cuenta piezas
listas y el historial de publicación de cada versión aparece en su detalle.
«Organizar esta tarea como banners» permite reutilizar una tarea anterior sin
entregables sociales ni fecha de publicación. Su configuración es inmutable para
no perder enlaces o cambiar el orden de piezas ya publicadas.

En IA · Imágenes web, «Tareas de Diseño» muestra solo tareas web de la marca
conectada (actualmente JDH Outdoor). Se elige la tarea completa y «Ver banners y
publicar». La misma vista se abre desde «Publicar» en la tarjeta/tabla de Diseño
o «Vista previa y publicar en la web» en el detalle. El acceso del tablero aparece
cuando la tarea está Lista y todas sus piezas están listas para usar.

La vista conjunta muestra el orden final con miniaturas de los banners nuevos,
reemplazados y conservados. En cada reemplazo se puede consultar la imagen
anterior. La persona revisa el orden, marca su aprobación y pulsa «Publicar en la
página web». WordPress recibe el carrusel completo en una sola escritura.
«Revertir publicación» restaura los elementos reemplazados o retira únicamente
las inserciones del lote, previa comprobación de la versión y el orden original.
La preparación de la vista previa solo lee WordPress.

Piezas pendientes, tarea no Lista, versiones obsoletas y posiciones inexistentes
o ambiguas bloquean publicar. No se asignan fotos de productos ni otras secciones
por coincidencia parcial. «Otra foto» conserva el reemplazo manual de productos
y otras imágenes; los banners vinculados ya no se publican individualmente.

Facebook y otras categorías organizan entregables; esta integración no publica
portadas de Facebook. Otras marcas pueden crear tareas Banner, pero no obtienen
acceso a JDH ni una conexión web nueva. El flujo preciso de tarea/pieza funciona
sin inferencia de Claude. Los límites de Drive privado y del chat libre siguen
los descritos en `ailyn-imagenes-jdh.md`.

## Implementación y permisos

La migración `20261216160000_banner_carousel_order.sql` guarda la operación y las
posiciones en `diseno_banner_tasks.web_plan`. La vista previa conserva la lista
anterior y el plan en `web_banner_batches.carousel_plan`. Las tareas anteriores
mantienen su comportamiento de reemplazo desde la posición 1 y sus recibos
siguen siendo reversibles. La API vuelve a comprobar el estado, los archivos,
las posiciones y la revisión de Inicio antes de publicar.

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


## Publicación conjunta de banners — 14 diciembre 2026

Implementación funcional `2aa3a1c8`, sobre producción `81344e6c`; rama
`codex/banners-publicar-lote`. Migración aditiva aplicada:
`20261214220000_web_banner_batches.sql`, con RLS y acceso solo desde servidor.
No altera la tarea real ni publica sus tres archivos durante QA.

`/api/web-images/banners` prepara, publica, cancela y restaura conjuntos. Requiere
sesión activa, permiso específico de imágenes y acceso a JDH; comprueba origen,
esquema y propiedad de la vista previa (Pedro puede revisar todas). Guarda la
aprobación, versiones de piezas y revisión de WordPress. Usa bloqueos de tarea y
sitio; las operaciones repetidas son idempotentes. Si una escritura queda sin
confirmar, bloquea reintentos automáticos y la señala para revisión.

Pruebas puras: `scripts/test-web-images.mjs` y `scripts/test-banner-batch.mjs`.
La segunda comprueba escritura única, orden, conservación de la cuarta posición,
textos/configuración, versiones obsoletas, duplicados, fallos y restauración.
API probada con cuentas temporales: tres imágenes reales de Drive, posiciones
exactas, autorización/origen, aprobación obligatoria, cambios de tarea/web,
cancelación y reintentos. WordPress real probado en una página temporal **en
borrador**: tres cambios juntos, lectura posterior y restauración; borrador eliminado
y portada pública comprobada intacta. No se inició sesión como Ailyn.

Publicación verificada en Hostinger: `/api/version = 2aa3a1c8`; se revalidó la
base `81344e6c` antes de promover exclusivamente el servicio app. Imagen previa
`distinto-agencia:before-batch-81344e6c`; fuente exacta en
`/docker/distinto-agencia/releases/2aa3a1c8`. Compilación local Next/TypeScript y
lint afectado aprobados. Configuración, credenciales y redes existentes conservadas.

Navegador real en candidato y producción: escritorio 1440×1000, móvil 390×844,
seis imágenes Antes/Por publicar cargadas, tres posiciones, cuarta preservada,
publicación deshabilitada hasta aprobar, cierre con teclado y accesos desde
chat/detalle/Kanban. Sin desborde ni errores de página. Se corrigió la selección
de `marca_id` para que el botón del tablero recibiera la marca real.
Evidencia `output/banners-publicar-dic14/produccion/` en la carpeta principal.
No se pulsó Publicar sobre la portada pública; la verificación de escritura real
se limita al borrador de WordPress descrito arriba.

## Publicación real de JDH y reversión · 15 de diciembre de 2026

En la tarea «3 BANNERS WEB JDH» se publicaron las posiciones 1, 2 y 3 desde
Diseño. La cuarta se conservó. La primera lectura de WordPress confirmó los
datos nuevos mientras el carrusel público aún mostraba las imágenes previas.
Tras actualizar la caché de Elementor se verificaron las cuatro diapositivas
en el navegador público. Las tres imágenes de respaldo siguen disponibles.
La restauración simulada con los valores guardados reprodujo la revisión
original completa. No se retiraron las ofertas de la portada pública.

Versión de la agencia en el VPS `334c5718`, basada en `2aa3a1c8`.
Al publicar o revertir, la app compara las posiciones del carrusel público
con el documento guardado. Si la comprobación falla, solicita una renovación
de la caché de Elementor y vuelve a leer el inicio sin repetir la escritura.
Si sigue sin confirmar, conserva el registro de WordPress y avisa al operador.
Una vista previa cancelada o fallida deja accesible la publicación anterior.

Pruebas en `app/scripts/test-public-carousel.mjs`, `test-banner-batch.mjs`
y `test-web-images.mjs`. Configuración y redes del VPS conservadas.
