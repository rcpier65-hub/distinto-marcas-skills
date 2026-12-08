# Ads — módulo de publicidad de Distinto

Base verificada: producción `b1328c9`, checkout `0464b273` (docs/pruebas posteriores).
Rama `codex/modulo-ads`. Producción sigue en Hostinger; no desplegar en Vercel.

## Operación

`/ads` reutiliza Marcas + Métricas, restringe cada consulta a las marcas permitidas y
bloquea clientes. Gerencia configura reglas, sube videos y vincula anuncios existentes.
No abre finanzas ni cambia permisos previos. Menú lateral y buscador incluyen Ads.

- Meta Graph oficial: cuenta, moneda, zona horaria, resultados agregados, diarios y
  anuncios/campañas. Lectura manual con caché por marca/cuenta/rango, paginación
  completa o error explícito, límite de 93 días y bloqueo de consultas simultáneas.
- Conversaciones atribuidas por Meta separadas de mensajes totales no conectados.
  No se suman aliases de compras, alcance diario ni ventas no atribuidas.
- Contenidos existentes marcados `objetivos=Anuncio` (también ADS/Reel Anuncio)
  ingresan automáticamente. Cola exige editado, aprobado y enlace final.
- El estado Aprobado existente, incluido el del cliente, es la fuente. El trigger
  rastrea URL, copy y editado_at. Cambios registrados invalidan la aprobación de
  la versión para Ads sin alterar el estado orgánico. Un cambio del binario en
  Drive bajo la misma URL sin actualización de editado_at no puede detectarse aún.
- Nuevo video: archivo privado MP4/MOV/WebM de hasta 50 MB o enlace HTTPS; crea
  una publicación Anuncio/REEL editada, pendiente de aprobación. No notifica ni publica.
  Las rutas media validan sesión/marca/origen propias y se excluyen del buffer de
  10 MB del middleware; prueba de carga de 11 MB y descarga anónima bloqueada.
- Vincular: relaciona un anuncio ya consultado de esa cuenta con su contenido.
  No crea, activa o modifica campañas. La clasificación ganador/prueba es interna.
- Automatización: reglas guardadas, topes, redistribución/aumento, cupo de pruebas,
  muestra mínima y simulación explícita. ÚNICOS modos aceptados: off/simulate.
  No existe ejecutor de gasto activo. Presupuesto existente se consulta en pauta_mensual,
  no se sobreescribe al cambiar un tope de automatización.
- Oral Beauty: muestra el último embudo agregado mensual disponible con fecha/sedes,
  separado del rango de Meta. No consulta ni envía pacientes/diagnósticos.
- Shopify: reconoce conexión existente y enlaza Reportes. La tienda compartida requiere
  separación y atribución antes de mostrar ROAS de Ads. Kommo y canales de mensajes
  quedan explícitamente pendientes; no se presentan cifras ficticias.

## Asistente

El 8-dic Pedro autorizó explícitamente reutilizar la sesión Claude del bot Retoz.
Servicio separado `distinto-ads-agent`, solo en red `distinto-agencia_default`,
sin puertos publicados. 0.75 CPU / 768 MB / 100 PIDs; filesystem de solo lectura,
tmpfs, usuario node, sin capacidades Linux ni nuevos privilegios. Usa el ejecutor
Claude instalado; no se reinició ni modificó el agente Retoz.

`ADS_AGENT_URL` y `ADS_AGENT_SECRET` solo en app.env. Token OAuth existente copiado
al archivo secreto `ads-agent/agent.env` (600), sin API paga de respaldo; comparte
cupo y expiración de la sesión. Si la sesión se renueva, renovar esa copia privada.
El archivo de instalación queda solo en el VPS; nunca versionar tokens.

El CLI corre con tools vacías, MCP vacío/estricto, sin settings ni sesión persistente,
con system prompt fijo, una respuesta y límite de 105 s. El modelo recibe exclusivamente
un contexto agregado de una marca, hasta 40 anuncios, diez contenidos y tres
intercambios previos del mismo usuario. No tiene acceso a archivos, MCP del otro
negocio, correo ni escritura en Meta. Propone textos/planes; no afirma ejecutar.
Servidor: una llamada simultánea y cuerpo máximo 70 KB. App: 15 consultas/hora
por usuario/marca, reserva transaccional y manejo de solicitudes interrumpidas.

## Datos y validación

Migración `20261207180000_ads_workspace.sql`: seis tablas privadas RLS y bucket
`ads-videos`, trigger limitado a metadatos de publicidad. Se cotejó el hash de
las 2379 publicaciones antes/después: ninguna modificada. Detectó 60 contenidos Ads.

Pruebas: `npx tsx scripts/test-ads.ts`, `test-ads-live.cjs` (QA propio, permisos,
RLS, CSRF, versiones, concurrencia, carga y bloqueo de ejecución), `test-ads-ui.cjs`
(Chrome 1440 y 390 px). No se inicia sesión como integrantes reales ni se gastan
presupuestos ni envían mensajes externos. El fixture QA debe limpiarse al terminar.

Publicación: build local; overlay .next sobre la imagen Linux activa. El VPS NO
compila Next. Antes de promover, revalidar /api/version y hash de imagen, conservar
compose/app.env y redes. El único cambio autorizado de entorno es la conexión Ads.

## Publicación y comprobación final

- Producción confirmada en `https://app.distintostudio.com/api/version`: `27126765`.
  Se volvió a comprobar `b1328c9` y su imagen inmediatamente antes de promover.
- Imagen activa: `sha256:13d7ce07c7b36897700822612d832f31d2dda5359f637ffe847cb06cfd8314fa`.
  Respaldo de la imagen anterior: `distinto-agencia:before-ads-b1328c9`.
  Fuente archivada en `/docker/distinto-agencia/ads-27126765/source-27126765.tar.gz`.
- Compose y app.env conservaron sus hashes durante la promoción. Las redes
  `distinto-agencia_default`, `distinto-agencia-supabase_default` y `transcriptor_net`
  siguen conectadas. App conserva 2 CPU / 2 GB; agente separado 0.75 CPU / 768 MB.
- Compilación, TypeScript, lint afectado, pruebas puras y pruebas API aprobadas.
  Chrome real en producción a 1440 y 390 px pasó navegación, contenido, reglas,
  diálogo de carga y chat, sin desborde horizontal ni errores de página.
- Claude respondió por el endpoint de la app; otro usuario de la misma marca no
  recibió su conversación. Login público responde 200; Ads anónimo redirige a login.
- Meta respondió para TypHouse, Oral Beauty y Manrique. La cola de Manrique mostró
  35 contenidos Ads, de los cuales 8 estaban editados y aprobados en esa lectura.
  Es una instantánea, no un número fijo ni prueba de anuncios activos.
- Se retiraron marcas, integrantes, usuarios Auth, archivos y contenedor de QA.
  Se verificaron cero registros QA restantes; el agente de Ads permanece activo.
  Las capturas quedan en `output/ads-dic08/produccion/` del workspace principal.
- No se activó ejecución en Meta: se publicaron lectura, contenidos, chat y
  simulación. Mensajes de todos los canales, Kommo y atribución de la tienda Shopify
  compartida siguen pendientes. No se modificaron presupuestos ni anuncios reales.

## Rediseño glass — 8 de diciembre

Producción actualizada a `95e4315f`, sobre `27126765` + continuidad documental.
Menú general cerrado al entrar a Ads, también en escritorio; se abre con el botón
de menú y cierra con Escape, el fondo o al cambiar de ruta. Fuera de Ads conserva
el layout normal. La lista lateral de marcas se reemplazó por un selector superior
«Cuenta / marca», solo nombres, sin emojis ni logos de cada marca.

Paneles, selector, pestañas y botones adoptan transparencias, desenfoque y acentos
morados. Se conservan el isotipo oficial y los iconos Lucide de las funciones.
No se modificaron consultas, permisos, anuncios, presupuestos ni credenciales.

Build y TypeScript aprobados. Lint del componente Ads pasa; AppShell mantiene el
único error previo de setState en el efecto de cambio de ruta, cotejado con la base.
Chrome en candidato y producción a 1440, 768 y 390 px verificó menú cerrado al
entrar, abrir/Escape, navegación a Tareas, regreso a Ads, cambio Manrique/TypHouse,
diálogos de carga y chat, y espacio para el control flotante de Oficina. Sin
desbordes horizontales ni errores de página. Se utilizó un usuario temporal propio;
solo lectura de las dos marcas, sin entrar a ninguna cuenta real del equipo.
Evidencia: `output/ads-glass-dic08/produccion/` en el workspace principal.

Imagen: `sha256:97cbfd6779377ce344acaa28db6720d8a5030e954a9a5b583c0a1dc825aed3c6`.
Respaldo: `distinto-agencia:before-ads-design-95e4315f`. Archivos de despliegue en
`/docker/distinto-agencia/ads-design-95e4315f`. Compile local y overlay Linux; hashes
de compose/app.env y tres redes intactos. Revalidar `/api/version` antes de continuar.

## Chat flotante central — 8 de diciembre

Producción `7dad7bb3`, sobre `95e4315f` y su documentación posterior. El asistente
abre una ventana glass centrada sin backdrop ni bloqueo del panel. Se puede mover
por la cabecera (puntero o flechas), centrar, minimizar y restaurar sin perder el
borrador, la respuesta o una consulta en curso. Escape minimiza. Enter envía;
Shift+Enter conserva salto de línea. Un fallo devuelve el texto al compositor.
Al cambiar de marca mantiene el aislamiento anterior: se cierra la conversación
de la marca previa. No se habilitaron herramientas de escritura ni gasto en Meta.

Build, TypeScript y lint del componente aprobados. Chrome real en candidato y
producción a 1440, 768 y 390 px verificó posición central, límites de arrastre,
teclado, panel utilizable, minimizar/restaurar borrador y respuesta, error recuperable
y cierre. Para estas pruebas de interfaz se interceptó únicamente POST de chat
con respuestas simuladas en el navegador: no se enviaron al agente ni se guardaron
en la base. No se usaron sesiones de integrantes reales. Capturas en
`output/ads-chat-dic08/produccion/` del workspace principal.

Imagen activa `sha256:a5e6c5770ff47cf822dc2723374a4a262696fd30256766e60e432740b3e9eca0`.
Retorno `distinto-agencia:before-ads-chat-7dad7bb3`. Fuente y overlay compilado
localmente en `/docker/distinto-agencia/ads-chat-7dad7bb3`; compose/app.env y las
tres redes conservados. Revalidar `/api/version` antes de modificar o publicar.

## Pastilla de chat permanente — 8 de diciembre

Producción `99f7895b`, basada en `7dad7bb3` y su documentación. Pedro precisó que
el campo de escritura debe estar siempre visible al entrar a Ads, como una pastilla
centrada abajo. Reemplaza el botón que abría el chat y la ventana arrastrable del
ajuste anterior. Al enviar, la conversación se despliega hacia arriba; minimizar
o pulsar Escape conserva el campo, el borrador, la respuesta y la consulta activa.
Sin fondo bloqueante: el panel sigue disponible. Se conserva el estilo glass,
el selector superior de cuentas y la barra general cerrada en Ads.

El compositor permanece montado durante la carga o error del contexto y al cambiar
de pestaña. Su entrada espera a la hidratación de React para no perder los primeros
caracteres. Las respuestas locales se concilian por ID con el historial del servidor.
Cambiar de marca inicia un compositor separado; no mezcla conversaciones. Ajuste
por visualViewport para mantener el campo sobre el teclado móvil. Las capacidades
del agente siguen siendo análisis y simulación; no se habilitaron cambios en Meta.

Build, TypeScript y lint del componente aprobados. Chrome en candidato y producción
a 1440, 768 y 390 px comprobó entrada inmediata, carga lenta, cambio de pestaña,
expansión, minimizar mientras responde, conservación de borrador/respuesta, error
del chat y del contexto, cambio de marca y altura reducida de 420 px. Sin errores
de página ni desborde horizontal. Respuestas de chat simuladas solo en el navegador,
sin enviar consultas al agente ni guardar mensajes. Usuario propio de QA; ninguna
sesión de integrantes reales. Evidencia: `output/ads-pill-dic08/produccion/`.

Imagen `sha256:f8e4b04645306b97575ba8a20ea64c0c3232415f4ed79c62fc1122abd14e62d8`.
Retorno `distinto-agencia:before-ads-pill-99f7895b`. Fuente y overlay compilado local
en `/docker/distinto-agencia/ads-pill-99f7895b`. Se revalidó versión e imagen antes
de promover; hashes de compose/app.env y tres redes intactos. Revalidar producción
antes del próximo cambio.

## Cabecera compacta — 8 de diciembre

Producción `0bc82de0`, sobre `99f7895b` y su continuidad documental. El selector
de cuentas pasa a una caja glass de 350 × 50 px junto al título de la marca en
escritorio. Se elimina el bloque grande duplicado de Ads/Distinto, el subtítulo
y el encabezado decorativo. El nombre permanece visible mientras carga la marca;
el selector conserva su etiqueta accesible y solo nombres, sin iconos de marcas.

En escritorio amplio, fechas, pestañas y acciones comparten una fila. En tablet
y móvil se distribuyen en filas legibles. Se reducen espacios y, en laptops con
menor altura, la gráfica se ajusta sin ocultar indicadores. El chat permanente
conserva su posición, borrador y expansión. Sin cambios de consultas, permisos,
anuncios, presupuestos ni funciones del agente.

Build, TypeScript y lint aprobados. Revisión con usuario propio de QA, en candidato
y producción, a 1440 × 900, 1366 × 768, 1024 × 768 y 390 × 844. Cambio de TypHouse
a Manrique, pestañas y chat comprobados; sin errores de página ni desborde. En
1440/1366 las métricas pasan de y=478/477 a y=210; la cuenta baja de 94 a 50 px.
La gráfica y sus indicadores quedan encima del chat en esas dos resoluciones.
En móvil las métricas pasan de y=546 a y=346. Capturas y medidas en
`output/ads-header-dic08/produccion/` del workspace principal. Sin consultas al
agente ni mensajes enviados; no se usaron cuentas reales del equipo.

Imagen `sha256:7974f7691e0b17a1351a42575c7daa785e99de8e1c4329513090b6927e4fe696`.
Respaldo `distinto-agencia:before-ads-header-0bc82de0`; fuente y compilación local
en `/docker/distinto-agencia/ads-header-0bc82de0`. Se revalidaron producción y
referencias antes de publicar. Compose/app.env y tres redes intactos. Verificar
nuevamente `/api/version` e imagen activa antes del siguiente cambio.

## 8-dic-2026 — Campañas, comparativa y biblioteca de pruebas

Base de producción `0bc82de0`, conservada en `6dfd71ac` (`5ee4153f` funcional + ajuste compacto).
Selector de campaña con objetivo real de Meta. La opción global se llama «Todas las campañas de esta cuenta»: la cuenta vinculada a TypHouse también tiene una campaña de Mil Ideas. No inferir exclusividad de marca por el nombre de la cuenta.

Snapshot v2 consulta agregados de cuenta y campaña, diarios y por anuncio. El alcance no se suma entre anuncios o días. El mes anterior usa el mismo tramo de fechas, recortado al último día del mes (31-mar → 28-feb); compara por posición del día y muestra fechas reales. Fallos del periodo anterior no eliminan la lectura actual. Cachés anteriores requieren «Consultar Meta» para cargar objetivos y desglose; cifras ausentes no se inventan.

Gráfico seleccionable de mensajes atribuidos, compras, inversión, leads, clics y, en TypHouse, pedidos/cobro neto Shopify. Barras, líneas y comparativa, lectura visible con hover/clic/foco, tabla accesible. Panel derecho compacto de activos reales, ordenado por inversión: miniatura, mensajes, resultado del objetivo, costo y calidad frente a la meta configurada. El vínculo abre el archivo asociado o el anuncio en Meta; no se inventan URLs de reproducción.

Shopify reutiliza la conexión existente, API `2026-10`, solo lectura. Solo se atribuye un pedido pagado o parcialmente reembolsado, no cancelado ni de prueba, cuando `customerJourneySummary.ready` y la **última visita** trae un ID de campaña conocido. El anuncio requiere ID exacto perteneciente a esa campaña; si el ID pertenece a otra, se rechaza la atribución. No hay fallback a primera visita, nombres parecidos, productos o total de la tienda. Se consulta `netPaymentSet.shopMoney` (neto de reembolsos). Fechas de pedido en Lima, sin nombres, correos, direcciones ni IDs de pedido en respuesta/cache. Paginación completa o error explícito; periodos antiguos requieren `read_all_orders`, comprobado disponible. Meta en USD y Shopify PEN no se dividen para calcular ROAS: se etiqueta el ROAS que informa Meta por separado.

Biblioteca restringida a objetivo Anuncio/Ads (no basta tipo de contenido Ads). «Publicado» requiere vínculo a anuncio; sin vínculo se indica «Sin publicación vinculada», porque puede haberse publicado manualmente. Selección de tanda guarda campaña y fingerprint; exige edición, aprobación vigente, permisos de gerente, origen válido y hasta `maxTests`. No publica ni toca presupuestos. Migración aditiva `20261208210000_ads_test_selection.sql` aplicada; RLS existente conservada. Una versión cambiada queda por revisar. La selección y la meta sin guardar sobreviven al refresco de foco.

Meta de costo y función principal/pruebas por campaña en `settings.campaignTargets`. Evaluación respeta objetivo de cada campaña, fecha de creación del anuncio, periodo cerrado, antigüedad de lectura, mínimo de resultados/días y tope mensual. El chat recibe la campaña elegida y sus agregados Shopify, con advertencia de monedas y atribución. El agente continúa sin herramientas de escritura. Flujo visible: lectura → preparar videos → evaluación → ejecución apagada, con historial real. **No se habilitó publicación, pausa, redistribución ni aumento automático**; topes/costos siguen por definir donde estaban vacíos. No se crearon campañas ni se movieron anuncios.

Recomendación incorporada: campaña principal por objetivo (ventas web separadas de mensajes), pocas variantes por tanda; campaña de pruebas independiente solo con presupuesto/volumen suficiente. Evitar fragmentación, usar Experimentos para comparar bajo condiciones controladas y validar calidad/atribución antes de escalar. No hay regla universal de aumento que garantice conservar aprendizaje ni transferencia de aprendizaje al duplicar.

Validación: build local, TypeScript, lint afectado y tests `test-ads.ts`, `test-ads-campaigns.ts`. `test-ads-campaign-live.cjs` crea y elimina sus propios usuarios/marcas y verifica RLS, origen, alcance, selección/fingerprint y exclusión por objetivo; nunca modifica anuncios reales ni manda correo. `test-ads-campaign-ui.cjs` usa fixture privado `/tmp/ads-design-qa.json` (setup QA existente), prueba datos reales TypHouse, selector, objetivo, hover/clic, líneas, comparación, Shopify, chat y anchos 1440/1366/1024/390; `TEST_BASE_URL` y `ADS_QA_OUTPUT` requeridos para entorno/salidas, `REFRESH=1` opcional realiza solo consultas. Datos del script corresponden al tramo 1–8 diciembre 2026. Capturas: carpeta de trabajo `output/ads-campaign-dec08/`.

Despliegue: compilación local, overlay `.next` en imagen Linux activa, candidato privado puerto8139 y posterior promoción. Artefactos `/docker/distinto-agencia/ads-campaign-6dfd71ac`, respaldo `distinto-agencia:before-ads-campaign-6dfd71ac`. Compose, env y las tres redes conservados. `/api/version` confirmado `6dfd71ac`. No se tocó Vercel ni el otro contenedor `distinto-app`.

Verificación final sobre el dominio público: pruebas de navegación/gráficos en los cuatro tamaños aprobadas; borrador de meta conserva su valor tras refrescar por foco. Consulta real adicional de Manrique: cuenta sin campañas en ese periodo, 35 contenidos con objetivo Ads, sin datos de Shopify ajenos. Se eliminaron los usuarios/marcas/archivos del test transaccional, el usuario de revisión visual, su fixture de sesión y el contenedor temporal; solo queda la app de producción. Setup reproducible de sesión propia: `scripts/test-ads-design-setup.cjs` y `--cleanup`, ejecutado con el entorno privado del servidor; nunca iniciar sesiones de trabajadores.
