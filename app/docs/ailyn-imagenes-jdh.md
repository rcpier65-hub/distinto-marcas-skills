# Chat de imágenes de JDH — 14 diciembre 2026

`/asistente-imagenes`, acceso en menú y botón «IA · Imágenes web». La asignación
explícita de `web_image_grants` habilita a Ailyn; Pedro supervisa todas las solicitudes.
No amplía el piloto de clientes ni los permisos del agente general de Retoz.

## Alcance

- Portadas/carrusel y fondos existentes de Inicio (Elementor, página 29164).
- Portada y fotos existentes de productos publicados, y portadas de categorías.
- Enlace de archivo o carpeta de Drive; JPG/PNG/WebP hasta 12 MB. La app valida,
  elimina metadatos y convierte a WebP antes de guardar una vista previa privada.
- Se elige un destino, se revisa el antes/después y se pulsa Publicar imagen.
  Restaurar anterior conserva el historial. Ninguna publicación sale del modelo.
- Campos y rutas fijos en servidor: no títulos, precios, stock, descuentos,
  usuarios, scripts, páginas nuevas ni conexiones de otras marcas.
- El catálogo inicial consulta hasta 100 productos y 100 categorías (JDH tenía 64
  productos al configurar). No incluye fotos de cada variante de WooCommerce.
- La carpeta de Drive muestra hasta 100 imágenes; para otra se utiliza el enlace
  directo. Solo se leen los archivos/carpetas indicados por el miembro autorizado.

La conexión Google actual solo tiene Calendario: los enlaces directos de fotos ya
compartidas funcionan igual que Portadas en Publicaciones, sin cambiar permisos.
Para carpetas y fotos privadas, Pedro dispone de «Conectar Drive» (consentimiento
OAuth). No se amplían permisos de Google ni se publican archivos automáticamente.

## Seguridad y consistencia

Cada API verifica sesión real, miembro activo, asignación y marca activa. La UI no
concede permisos. Clientes y otros miembros están excluidos; Pedro puede supervisar.
POST exige mismo origen; esquema estricto rechaza campos/acciones no permitidos.
Tablas y bucket privados, sin acceso directo de `anon`/`authenticated`.

La IA recibe nombres y claves de destinos, sin token WordPress, Google ni acceso
al servidor. Servicio `distinto-web-images-agent` separado, sin herramientas, shell,
MCP, historial persistente ni archivos montados. Usa el Claude existente del VPS.
La aplicación usa únicamente la conexión JDH que Pedro tenía en la bóveda del agente;
las credenciales quedan en `app.env` (600), nunca en la UI ni en Git.

Un enlace directo y destino seleccionado no necesitan inferencia. La cuenta de
Claude respondió el 14-dic `usage_limit_reached` (cupo semanal); ese flujo exacto
permanece disponible. No se activó facturación ni se cambió de cuenta. Las consultas
libres muestran el límite y vuelven a funcionar cuando el proveedor tenga cupo.

Solicitudes persistentes e idempotentes, 20/h por usuario; bloqueo de escritura
por sitio, revisión del estado antes de aplicar/restaurar y lectura tras guardar.
Una respuesta incierta no se repite automáticamente. Las modificaciones externas
se comprueban antes de guardar; WordPress REST no ofrece transacción compartida
con agentes externos, por lo que deben evitar editar la misma portada a la vez.
Los archivos previos de WordPress se conservan para restaurar.

## Operación

Migración: `supabase/migrations/20261214090000_web_images.sql`.
Servicio: `deploy/web-images/server.cjs`, Dockerfile; registrado en compose VPS.
Variables privadas de app: `JDH_WP_USER`, `JDH_WP_APP_PASSWORD`,
`WEB_IMAGES_AGENT_URL`, `WEB_IMAGES_AGENT_SECRET`.
Servicio IA: `web-images/agent.env` con su secreto y `CLAUDE_CODE_OAUTH_TOKEN`.
No reiniciar, modificar ni dar acceso al agente general de Retoz.

Prueba pura: `node --experimental-strip-types scripts/test-web-images.mjs`.

## Publicación y verificación

Producción Hostinger publicada el 14-dic-2026: `/api/version = ea662b7b`.
Se revalidó `4931d759` antes del reemplazo y se conservó además el cambio de
Diseño de `0186ddb4` de otro chat. Rama `codex/ailyn-imagenes-jdh`.
La compilación se ejecutó localmente con la configuración pública del VPS; no
cambiaron dependencias ni archivos públicos. Imagen probada primero en un
contenedor privado, sin rutas Traefik. Fuente exacta archivada en
`/docker/distinto-agencia/releases/ea662b7b`; imagen de retorno
`distinto-agencia:before-images-4931d759`. Solo se recreó el servicio `app`;
los otros agentes y servicios permanecieron intactos.

- Build Next.js/TypeScript y pruebas puras aprobados.
- Se consultaron 539 destinos de imagen reales en JDH.
- Cuentas temporales: anónimo, miembro sin asignación, asignación revocada y
  miembro inactivo bloqueados. Historial separado y acción de otro usuario 404.
  Campos ajenos al esquema y origen externo rechazados.
- Una foto existente compartida de Drive se descargó, validó y convirtió a
  vista previa privada. No se alteraron el archivo ni sus permisos de Drive.
- Publicación real únicamente en un producto temporal en borrador, restauración
  de la galería vacía y segunda solicitud idempotente comprobadas. Nombre,
  descripción, precio y estado del producto permanecieron iguales.
- Navegador real: selección, preparación, vista previa cargada, cancelación y
  diseños 1440×1000 / 390×844 sin desborde horizontal ni errores de página.
- Producción: login 200, versión y API con cuenta temporal, acceso al menú y
  catálogo comprobados. La asignación real de Ailyn se comprobó en la base;
  no se inició sesión como Ailyn ni se cambió su contraseña.

Evidencia visual local: `output/ailyn-imagenes-dic14/` en la carpeta principal.
Los límites externos de Claude y Drive descritos arriba permanecen: no afirmar
que consultas libres o carpetas privadas están verificadas hasta reautorización
respectiva. El reemplazo guiado mediante enlace compartido está disponible.

Limpieza final verificada: cuentas y asignaciones de QA, solicitudes y vistas
previas temporales, medio de WordPress y producto borrador eliminados. El archivo
original compartido de Drive se conservó. Contenedor de QA y túnel cerrados.
