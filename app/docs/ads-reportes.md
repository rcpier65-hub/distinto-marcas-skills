# Reportes mensuales dentro de Ads — 8 diciembre 2026

## Alcance

- Pestaña `Reporte` dentro de `/ads`; `/reportes` redirige a ella. Vista ancha con tarjetas glass, selector mensual, PDF existente e historial.
- El módulo interno usa sesión, Marcas/Métricas y acceso a la marca; ya no requiere PIN. Escritura de cifras limitada a gerencia. El portal de clientes conserva sus controles anteriores.
- Al entrar consulta Shopify y Meta para TypHouse y Meta para Mil Ideas. Ventana de 10 minutos para evitar consultas repetidas; actualización manual con intervalo de 30 segundos.
- El único formulario nuevo recibe venta directa, total acumulado con marketplaces y total general, cada uno con soles y pedidos. No se suman estos tres niveles.

## Lógica conservada

`WhatsApp = venta directa informada por el cliente - Shopify` (monto y pedidos).

Shopify es toda la tienda: pedidos creados en el mes de Lima, pagados o parcialmente reembolsados, excluyendo cancelados y pruebas. Mantiene el cálculo anterior basado en `currentTotalPriceSet`, con control de moneda PEN. No es la atribución UTM de los anuncios. Para meses anteriores a 59 días requiere `read_all_orders`; una lectura incompleta no reemplaza los datos anteriores. Meta y el tipo de cambio mantienen las fuentes del reporte existente.

La relación venta directa/inversión es comercial, no una atribución de compras de Meta. No se mezclan monedas.

## Separación de marcas

`lib/ads/brand-scope.ts` clasifica nombres Mil Ideas (incluye espacios, guiones y guiones bajos). TypHouse los excluye de campañas, anuncios, series, comparación, comercio y totales. El filtro se aplica también a cachés anteriores y a las plantillas de automatización.

Mil Ideas tiene dos fuentes de lectura autorizadas: sus campañas en la cuenta compartida TEAM LITTLE JOE (USD) y su cuenta propia Mil Ideas (PEN). Se seleccionan por separado. No se cambió su vínculo de página/Instagram ni la cuenta original de automatización. El reporte mensual conserva el criterio existente: campañas Mil Ideas de TEAM LITTLE JOE.

Meta consulta agregados filtrados por IDs de campaña. Para limpiar una caché mezclada se suman solo métricas aditivas; alcance único no se suma entre campañas. Un caché antiguo sin campañas queda sin totales atribuibles hasta actualizar.

## Datos cargados para noviembre 2026

| Marca | Directa | Con marketplaces | Total general |
|---|---|---|---|
| TypHouse | S/18,836 / 271 pedidos | S/19,703 / 301 | S/79,800 / 380 |
| Mil Ideas | S/19,500 / 110 pedidos | S/27,679 / 172 | S/39,503 / 196 |

Lectura verificada: TypHouse Shopify S/2,127.72 / 30; WhatsApp calculado S/16,708.28 / 241; Meta USD832.87 y 2,222 conversaciones. Mil Ideas Meta USD422.80 / 2,100 conversaciones. Son instantáneas, no valores fijos del código.

Respaldo de las dos filas previas: archivo privado en `/docker/distinto-agencia/ads-report-9dc8e14d/reportes-noviembre-before-dec08.json`. Las actualizaciones usan transacción y bloqueo por marca/mes; control de versión evita sobrescribir cifras de otro editor. Actualizar proveedores conserva el dato de cliente más reciente y el estado publicado previo.

## Validación

- TypeScript, compilación Next y lint afectados aprobados.
- `npx tsx scripts/test-ads-brand-report.ts`: nombres, separación, cachés, agregados, anuncios pausados, fórmula WhatsApp y totales acumulados.
- `test-ads-delivery.ts` y `test-ads-campaigns.ts` conservados y aprobados.
- Prueba real con cuenta temporal propia limitada a dos marcas: carga de cifras, conflicto de edición 409, actualización sin sobrescribirlas, conexión real Meta/Shopify, rechazo de otra marca/cuenta, anónimo y Origin incorrecto.
- Noviembre: API de Ads coincide con reporte por marca (USD832.87 / 2222 y USD422.80 / 2100).
- Diciembre: comprobado que TypHouse no enumera Mil Ideas y Mil Ideas sí muestra sus tres campañas, incluyendo las apagadas.
- Regresión real TypHouse: 1 activo, 6 apagados en campaña Regalos, activo en LEARNING; conserva ventas de anuncios apagados.
- Navegador: entrada desde `/reportes` sin PIN, cambio de marca conserva Reporte, datos reales y diseño ancho 1440×1000; móvil 390×844 sin desborde horizontal.

No se cambiaron anuncios, presupuestos, automatización activa ni vínculos de Meta. No se enviaron reportes por correo.

## Publicación y cierre

- Producción publicada y comprobada: `/api/version` = `bb80a2bb`, rama `codex/modulo-ads`. Base vigente `8eae244d`; commits funcionales `9dc8e14d` y `bb80a2bb` (este último aclara los indicadores propios de Mil Ideas).
- Se cotejaron versión e imagen activa justo antes de promover el candidato. Configuración `app.env` y `docker-compose.yml` idéntica después. Respaldo de imagen `distinto-agencia:before-ads-report-bb80a2bb` y fuente completa del commit conservados en VPS.
- API pública: mismas cifras, aislamiento, fuentes autorizadas y controles de acceso aprobados. Navegador público: `/reportes` lleva al reporte sin PIN y el selector conserva la pestaña al cambiar de marca. Guardado del formulario comprobado con las mismas cifras autorizadas.
- Se observó un error React #310 en el AppRouter al interrumpir con navegación la transición de login de QA. La carga directa nueva y la navegación TypHouse → Mil Ideas se verificaron sin errores. No se modificó el router de Next ni el login en esta tarea.
- Candidato sin automatización de Ads ni correo financiero habilitados. Las verificaciones no alteraron anuncios/presupuestos. Cuenta temporal propia, pestañas y túnel retirados al cerrar.

## Embudo en Reporte — 9 diciembre 2026

- Producción `/api/version` = `cc90bda3`, basada en `bb80a2bb`. Se conservaron los cambios de todos los módulos; commits `1dbb0f51` y `cc90bda3`.
- `ReportFunnel` aparece primero en la columna de resultados, antes del desglose por canal. Reutiliza `computeDirecto` y los formateadores del reporte anterior: conversaciones, pedidos web (solo TypHouse), pedidos WhatsApp, total directo en pedidos/soles, conversión y variación mensual cuando existe base.
- Noviembre comprobado: TypHouse 2,222 conversaciones, 30 web, 241 WhatsApp, 271 directos y 10.8%; Mil Ideas 2,100 conversaciones, 110 pedidos y 5.2%, sin bloque Shopify. No se suman marketplaces ni el total general. La explicación distingue canales independientes y conversión comercial de atribución individual de Meta.
- Diseño glass, franjas con números grandes y detalle de cálculo desplegable. Escritorio 1440×1000 y móvil 390×844 revisados con cuenta temporal propia; cero errores de consola y sin desborde horizontal. Corregido el color heredado de los textos pequeños, verificado blanco en el candidato final.
- Lint afectado, compilación/TypeScript y `test-ads-brand-report.ts` aprobados. API pública comprobó cifras, acceso por marca, origen y anónimo. JS y CSS públicos cotejados por SHA-256 contra el build revisado. PDF anterior conservado, ya contiene su embudo.
- Durante una actualización de TypHouse, Meta respondió temporalmente no disponible; el aviso y la última lectura conservada funcionaron. No se modificaron fórmulas, ventas informadas, campañas, presupuestos ni configuración. Cuenta temporal propia, candidato y túnel retirados. La imagen previa queda como respaldo; `app.env` y compose conservaron su SHA-256.

## Historial, indicadores y productos — 9 diciembre 2026

- Producción `/api/version` = `4931d759`, basada en `cc90bda3`. Commits funcionales `53517063` y `4931d759`; rama `codex/modulo-ads`. Versión e imagen cotejadas antes de preparar y promover. `app.env` y compose conservaron sus hashes; imagen previa `distinto-agencia:before-ads-history-4931d759` y archivo de fuentes en el VPS.
- El historial mensual es visible, con barras, líneas y tabla; filtros de seis/doce meses o todo el historial, inclusión del mes en curso y selección de mes para abrir el reporte. Hover/foco/tocar muestra valor y variación. La tabla agrupa resultados, eficiencia, canales o todas las métricas. Meses ausentes son nulos, las líneas no conectan huecos y el mes parcial no se compara con uno cerrado.
- Nuevos indicadores reutilizan `computeDirecto`: ROAS comercial, CAC estimado, costo por venta, ticket, conversión WhatsApp, costo por mensaje, conversaciones y marketing total. Las ayudas exponen las fórmulas. CAC conserva `(Ads + gestión con IGV) / pedidos`, no se presenta como adquisición de clientes únicos. ROAS es comercial, no atribución Meta. Si falta la cifra del cliente no se sustituyen ventas/pedidos directos por Shopify para calcular estas métricas.
- Shopify conserva el top cinco anterior para PDF y guarda adicionalmente todos los productos en `extra.productosShopify`. Se pagina también el detalle de pedidos con más de 50 líneas, y se abortan lecturas incompletas para preservar datos anteriores. Ranking top diez y tabla completa, buscador y orden por unidades/importe. Los importes son `originalTotalSet` y unidades originales de pedidos pagados/parcialmente reembolsados: se indican como brutos, antes de descuentos/devoluciones, sin envío; no se confunden con el neto de la tienda. Se mantiene API 2026-10 y no se amplían permisos.
- Lectura real noviembre: TypHouse conserva doce meses enero–diciembre 2026 y 37 productos (primero Fresh Pine, 8 unidades, S/199.20 bruto); Mil Ideas conserva noviembre/diciembre, cero productos Shopify. Cliente sigue S/18,836/271 en TypHouse y S/19,500/110 en Mil Ideas; Shopify TypHouse S/2,127.72/30. Meses previos sin registro no se inventan.
- Validación: compilación/TypeScript y lint de archivos afectados, `test-report-analytics.ts`, `test-shopify-report.ts` y `test-ads-brand-report.ts` aprobados. Casos de ceros, nulos, huecos, meses parciales, filtros de marca, paginación, estados de pedido, moneda y fallo parcial cubiertos.
- Navegador candidato: 1440×1000 y 390×844, gráficos/tabla, selector ROAS/CAC, cambio de mes desde gráfica, diciembre pendiente, búsqueda Universitario y orden de productos, cambio a Mil Ideas; sin desborde horizontal ni errores de consola. Ajustes finales de textos y foco verificados en navegador. API pública confirmó datos y guardas de acceso/origen. JS y CSS públicos idénticos por SHA-256 al build revisado.
- No se modificaron cifras del cliente, campañas, anuncios, presupuestos, permisos ni correos. La actualización automática de proveedores sí guardó sus nuevas lecturas y el ranking completo. PDF y embudo conservados. Cuenta temporal propia de QA, candidato y túnel retirados al finalizar.
