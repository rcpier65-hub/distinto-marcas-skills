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
