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
