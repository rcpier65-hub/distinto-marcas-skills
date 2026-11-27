# Asistente web de clientes — piloto del 27 de noviembre de 2026

## Alcance autorizado

Pedro aprobó empezar con 100.000 tokens por marca/mes y 20.000 por solicitud, después de analizar los chats de TypHouse y Mil Ideas. Esta primera entrega permite probar el chat y la aprobación de textos sobre un **borrador ficticio**, sin modificar sitios publicados. El cliente había indicado que las conexiones de edición a sus webs se completarían después.

- Propietario: `/settings/asistente-web`. Solo Pedro, usando la comprobación de propietario existente (miembro activo con correo `pedro@agenciadistinto.com`).
- Cliente: botón a la derecha de `/cliente`, exclusivamente si su marca tiene el piloto habilitado. Cada cambio de marca remonta el chat; no mezcla historias.
- Marcas preparadas: TypHouse (`little-joe`) y Mil Ideas (`mil-ideas`), **desactivadas para clientes por defecto**.
- Textos de prueba: título, descripción y botón. Muestra antes/después y exige pulsar «Aplicar al borrador»; aplicación transaccional y con control de versión. Descartar y guardar para la agencia también quedan registrados.
- Cambios de imágenes/precios, promociones, rediseños e integraciones se clasifican para revisión de la agencia. Esta entrega no ofrece edición real de Shopify/WordPress, ejecución de código, shell ni acceso a conversaciones de Codex/Claude.
- La conexión Shopify existente es de reportes. No se cambiaron sus credenciales, permisos ni productos. Antes de habilitar escritura deberá implementarse un adaptador acotado y asignar recursos por marca (TypHouse y Mil Ideas comparten tienda).

## IA y consumo

Una llamada a Responses API por envío, modelo fijo `gpt-6.1-terra`, `reasoning.effort=none`, salida máxima 3.000, `store=false`. Contexto: instrucciones, un borrador, mensaje actual y como máximo una solicitud anterior del **mismo usuario y marca**. No se reenvían chats de desarrollo ni datos internos del portal.

Se reserva un límite conservador de entrada usando bytes UTF-8 del payload + 512 de framing, más la salida máxima. Se rechazan peticiones que excedan 20.000 antes de llamar a la API. La reserva es atómica bajo bloqueo por marca y se liquida con los tokens reales reportados; caché ya forma parte de entrada, razonamiento ya forma parte de salida. No se duplican.

Cada envío es una solicitud facturable; continuar la conversación hace otra llamada, que muestra su propio consumo. La cuota mensual se comparte entre todos los usuarios de una marca, incluyendo las pruebas del propietario. Mes calculado por PostgreSQL en America/Lima. Advertencia al 80% y bloqueo por saldo insuficiente para reservar.

Tope monetario adicional: US$1 por marca/mes. Es una estimación conservadora de todos los tokens a US$5/millón, precio de salida estándar consultado el 27-nov-2026; no representa una factura ni un cargo. Revisar esta constante si se cambia de modelo o tarifa. No hay herramientas externas de pago en el piloto.

Identificador idempotente por envío. Reintentos con el mismo ID no vuelven a llamar al modelo; un payload distinto con ese ID se rechaza. Solo una generación simultánea por marca. Timeout, error 5xx o falta de métricas conservan la reserva; tras 2 minutos se muestra resultado incierto, sin reintentar automáticamente. El administrador debe conciliar el consumo con el proveedor antes de liberar una reserva incierta. Un error de validación de la respuesta con uso conocido cuenta ese uso aunque no se pueda aplicar la propuesta.

## Seguridad y datos

Migración aditiva `20261127090000_web_assistant_pilot.sql`: tablas privadas con RLS, sin acceso anon/authenticated; RPC exclusivamente service_role. Todas las rutas verifican sesión, marca activa, vínculo `marca_clientes` o propietario. El permiso de la interfaz no sustituye las comprobaciones del servidor. El middleware permite únicamente la ruta exacta `/api/cliente/asistente-web` para clientes.

Mutaciones con Origin y cuerpo limitado a 16 KB; esquema estricto, sin parámetros de modelo, proveedor, API, credenciales ni herramientas controlados por clientes. Respuestas de IA validadas de nuevo; tres campos permitidos y texto plano. SQL vuelve a validar los cambios. La confirmación no usa texto libre de IA como instrucción ejecutable. La vista nunca interpreta HTML de la respuesta.

## Verificación

- `node scripts/test-web-assistant.mjs`: conteo sin duplicados, contexto, validación, campos y HTML.
- `node scripts/test-web-assistant-live.mjs`: usuarios/marcas desechables, aislamiento, CSRF, RLS, pausa, concurrencia, cuota, reserva incierta e idempotencia; limpia sus fixtures por defecto.
- `RUN_AI=1 ...`: diez solicitudes pequeñas al proveedor, métricas reales, aplicación/reintento/descarte/propuesta obsoleta. Requiere saldo.
- Para verificar el flujo sin créditos: iniciar **solo el servidor local** con `NODE_OPTIONS="--import=./scripts/qa-web-assistant-provider.mjs" next dev --webpack`; después ejecutar el script con `RUN_AI=1 SIMULATED_PROVIDER=1`. El preload rechaza producción y no está importado por la app. Sus métricas son ficticias y **no sirven para dimensionar el plan comercial**.

## Bloqueo comprobado

El 27-nov-2026 la API configurada lista modelos, pero generar devuelve HTTP 429, tipo `insufficient_quota`, código `credit_balance_exhausted` («no credits remaining»). No se compró saldo ni se cambiaron credenciales. Las diez pruebas reales de calidad y consumo quedan pendientes hasta resolverlo. Los clientes no deben recibir un asistente anunciado como operativo antes de completar esa verificación.

Fuentes oficiales: https://developers.openai.com/api/docs/models/gpt-6.1-terra y https://developers.openai.com/api/docs/guides/structured-outputs.
