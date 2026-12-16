# Mantenimiento de JDH Outdoor

El portal de JDH en `/cliente` muestra **Asistente web · Precios** al contacto habilitado. Pedro puede abrir el mismo panel en [Asistente web](https://app.distintostudio.com/settings/asistente-web?marca=25f7d1e5-edfd-4e8b-98de-c248b0466b7e), pausar el acceso del cliente y revisar el historial de la marca. **Otro cambio** guarda una solicitud en Conversaciones para que la revise la agencia.

## Flujo del cliente

1. Busca un producto, escribe una línea por producto o selecciona **Subir PDF**. Por ejemplo, «Cambia la chaqueta Misti a S/ 279». El archivo necesita texto seleccionable. El navegador agrupa las palabras de una misma línea y muestra las filas sin precio reconocido. El PDF permanece en el dispositivo. El límite es de 12 MB, 50 páginas y 100 filas de precios.
2. Para una petición en lenguaje libre, pulsa **Interpretar mensaje con Claude**. Solo se envían al intérprete el texto que escribes, los nombres y los códigos del catálogo. El buscador, la lectura de PDF y los mensajes sencillos funcionan sin consumir esa cuota.
3. Revisa el producto, el tipo de cambio y el importe. El precio normal conserva la oferta vigente. Precio único la retira. También puedes cambiar solo el precio de oferta o quitar la oferta.
4. En **Ver cambios**, compara los importes y elige las tallas y colores. Si Claude preparó la propuesta, marca las variantes deseadas. Los precios se guardan en WooCommerce al aprobar la selección y pulsar **Publicar en la tienda**. La propuesta vence a los 30 minutos.
5. El historial muestra el resultado por producto. Ante una respuesta incompleta, usa **Comprobar**. Si ocurre un error, el lote se detiene y conserva los productos ya publicados. **Revertir** comprueba los precios vigentes antes de restaurar las variantes modificadas.

## Operación

- Aplicar una vez la migración `20261216190000_jdh_web_prices.sql`. El permiso vincula la marca, la cuenta y la relación del portal. La migración lo asigna únicamente si hay un solo contacto confirmado ajeno al equipo. El interruptor del propietario habilita la marca. Los nuevos contactos necesitan una autorización individual en `web_price_grants`.
- El intérprete de JDH en `deploy/web-images/server.cjs` mantiene rutas separadas para imágenes y precios. La ruta privada `/prices` usa Claude sin herramientas. La API del portal comprueba identidad, origen, permiso, cupo y catálogo. El modelo solo prepara propuestas. Se conserva el presupuesto de tokens del portal, con una reserva de hasta 20 000 tokens por solicitud y liquidación según uso.
- La escritura acepta exclusivamente los campos de precio normal y de oferta de variantes publicadas en PEN. Las promociones con fechas, las variantes incompletas y los productos con precios especiales requieren revisión manual. Se comparte el bloqueo de la web con el publicador de imágenes. El sistema vuelve a leer WooCommerce antes y después de escribir. Otros administradores de WordPress pueden editar por fuera de este bloqueo.
- Prueba de lógica con Node 24 desde la carpeta app mediante `node scripts/test-jdh-prices.mjs`. Ejecutar pruebas de escritura sobre un catálogo simulado con credenciales ficticias. Para comprobar la tienda real, detenerse en la vista previa.
