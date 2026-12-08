# Ejecución Ads — 8 de diciembre de 2026

Pedro autorizó implementar ejecución y dos estrategias por marca. Eligió TypHouse
como piloto y rechazó exigir un CPA o tope mensual fijo: comparar rendimiento
relativo y conservar los presupuestos actuales. Este motor no escribe presupuestos,
no activa campañas/conjuntos y no modifica anuncios creados fuera del flujo.

## Operación

- Automatización permite elegir conjunto principal, anuncio de referencia y modo.
- Mismo conjunto: publicar nuevos videos aprobados y conservar los mejores.
- Campaña separada: evaluar en el conjunto de pruebas, reutilizar el creativo en
  un anuncio de la principal y pausar el original solo al verificar entrega activa.
- Validación de cuenta, página, Instagram, objetivos, píxel/evento y atribución.
  Las opciones se limitan a campañas identificadas por anuncios activos de la página
  vinculada. Compartir cuenta/píxel no autoriza campañas de otra marca.
- Solo contenidos de esa marca con objetivo Ads, edición, aprobación de la versión,
  enlace y copy. La firma cambia al cambiar video/copy: exige nueva aprobación.
- Cola automática opcional; alternativa: selección manual por campaña existente.
- Máximo de pruebas simultáneas; bloqueos ocupan cupo para evitar sobrepublicación.
- Comparación conservadora dentro del mismo conjunto, 28 días cerrados dejando
  dos días completos de atribución, al menos 7 días de entrega y evidencia relativa.
  Baja asignación no implica bajo rendimiento. No es un experimento aleatorizado
  ni prueba de rentabilidad; compras son las atribuidas por Meta. Shopify conserva
  su reporte separado de pedidos atribuidos mediante UTM.
- Enfriamiento por anuncio y por flujo. Nunca modifica anuncios previos utilizados
  como referencia. Una nueva copia no hereda aprendizaje.

## Seguridad y continuidad

Planes, jobs e intenciones privadas con RLS. El bloqueo PostgreSQL impide dos
ejecutores simultáneos; una intención se guarda antes de cada escritura remota.
Un timeout o respuesta desconocida bloquea reintentos. El administrador debe
revisar Meta; no se recrea un anuncio por asumir que falló. Cada paso verifica
autorización vigente, marca y versión aprobada. Detener el motor no pausa los
anuncios ya publicados. Se muestran estados y registro de actividad.

Video privado: enlace HMAC por job/versión con 45 minutos de vigencia. Sirve el
archivo de la marca, admite Drive privado dentro de su carpeta y archivos del
bucket privado. No es un proxy de URL elegida por el visitante. Credenciales
siempre en servidor. El LLM del asistente sigue siendo de solo lectura.

## Meta y despliegue

La cuenta actual enumera herramientas de escritura, pero una creación técnica
EN PAUSA fue rechazada con `Authorization Error`. La consulta posterior verificó
cero anuncios de prueba creados. El token tenía ads_read y ads_mcp_management,
sin ads_management. El motor espera el permiso ads_management; el botón de OAuth
lo solicita explícitamente solo al propietario, conserva permisos previos y PKCE.
No afirmar ejecución real validada hasta completar autorización y prueba real.

Cron POST `/api/cron/ads-automation`, Bearer exacto CRON_SECRET y bandera
ADS_AUTOMATION_WORKER_ENABLED=1. Candidato de QA lleva bandera 0. La ruta rechaza
headers de User-Agent como mecanismo de autorización. Revisión cada 10 minutos;
UI lee estado cada 30 segundos sin ejecutar escrituras.

Pruebas: `test-ads-automation.ts` (criterio y formatos),
`test-ads-automation-engine.ts` (fixture propio y Meta inyectado: ambas rutas,
pausas, cooldown, aprobación revocada, duplicación, respuesta ambigua y apagado).
El proveedor de prueba solo existe como dependencia interna; ningún endpoint
acepta herramientas, tokens ni un proveedor arbitrario del cliente.

## Publicado y verificado

- Producción `/api/version`: `6217d2e8`, sobre `6dfd71ac`. Imagen candidata
  compilada localmente, probada en puerto privado y promovida conservando las
  tres redes. Migración aditiva aplicada y cron verificado cada 10 minutos.
- TypHouse: modo mismo conjunto, `120252864645320755` (Regalo / Amigo secreto),
  campaña `120252864561760755`, referencia `120252864693640755`.
  Presupuesto existente leído: USD 15/día del conjunto; nunca se modificó.
  Plan `3be9094e-cfc7-439c-bce4-2957e698865e`, autorizado por la solicitud de Pedro,
  pendiente de permiso de Meta. Ningún anuncio real activado, pausado o duplicado.
- Cero videos listos de TypHouse al verificar: el contenido Ads existente no
  estaba editado. No se cambió ninguna aprobación ni estado del equipo.
- QA: TypeScript, build, lint nuevo, regresiones Ads, pruebas del motor con Meta
  simulado y API/RLS/CSRF. Navegador Chromium 1366×900 y 390×844 en candidato y
  producción: dos modalidades, selector de conjuntos, ausencia de Mil Ideas en
  destinos, autorización pendiente y sin desborde horizontal. Capturas en
  `output/ads-automation-dec08/production` del workspace principal.
- La creación técnica real en pausa fue denegada por Meta; lectura posterior
  confirmó cero anuncios técnicos creados. La ejecución real sigue sin validarse
  hasta que el propietario autorice ads_management y exista contenido elegible.
