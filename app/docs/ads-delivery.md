# Estados actuales y resultados por anuncio

Cambio solicitado por Pedro el 8-dic-2026: conservar anuncios apagados en gris,
mostrar aprendizaje y destacar compras por video a la derecha.

- El panel enumera activos y pausados; orden descendente por resultado del objetivo.
  Mantiene compras/mensajes y costos históricos de los apagados. La cantidad activa
  se calcula con effective_status actual, incluso si el padre está pausado.
- Meta entrega aprendizaje a nivel de conjunto: LEARNING, SUCCESS o FAIL. Un campo
  ausente/desconocido se muestra como no informado, no como aprendizaje completado.
  Referencia oficial: https://developers.facebook.com/docs/marketing-api/reference/ad-campaign-learning-stage-info/
- POST action delivery usa los mismos permisos de marca y protección de Origin que
  Ads. Solo lee Meta. Admite únicamente marca y periodo, nunca IDs arbitrarios.
- Actualiza estado al cargar, recuperar foco/conexión/visibilidad y cada 60 segundos
  con la pestaña visible. Cache compartida 30 s y el mismo bloqueo PostgreSQL del
  refresco completo; evita colisiones entre usuarios. Un fallo conserva la lectura
  con aviso. Una respuesta tardía no pisa otra cuenta/periodo ni un estado más nuevo.
- deliveryAt es independiente de at. No modifica totales, series, compras Shopify,
  atribución o updated_at de métricas. Consultar Meta mantiene el refresco completo.
- Un anuncio omitido se vuelve desconocido; nunca se infiere que sigue activo.
  La lectura completa conserva también pausados sin métricas del periodo.
- Shopify queda explícitamente como pedidos atribuidos por UTM; no se convierte
  en el total de pedidos de tienda ni se atribuyen orgánicos a anuncios.

Verificación real de lectura: campaña TypHouse 120252864561760755, 1 activo
(Pack Primera Compra, 120252864693900755), 6 apagados. El conjunto del activo
reportó LEARNING. No se modificaron campañas, anuncios, presupuestos o permisos.

Pruebas: scripts/test-ads-delivery.ts y scripts/test-ads-delivery-live.cjs.
La prueba live usa una cuenta QA propia temporal y no accede como ningún empleado.
Las expectativas exactas 1/6 son la instantánea de esta revisión; si Pedro cambia
anuncios en Meta, cotejar el estado real antes de ajustar esas aserciones.
