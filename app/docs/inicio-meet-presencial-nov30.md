# Inicio con accesos a reuniones y clientes nuevos presenciales

Base de producción comprobada: `908e463f44e3c62120d359b7512283dcc287073a`.
Checkout de trabajo basado en `0237bc2b` (solo documentación después de esa base).

## Comportamiento

- Pedro ve las próximas seis reuniones debajo del saludo, antes de las acciones y métricas. Tarjetas glass adaptadas a móvil con desplazamiento horizontal y botones directos a Meet o Maps.
- Las reuniones se leen de la misma agenda y registros históricos que antes. Los permisos de calendario y marcas no cambian. Canceladas, realizadas y horarios terminados se excluyen; las reuniones en curso permanecen.
- GET privado `/api/inicio/reuniones` refresca solamente las reuniones cada 30 segundos, al recuperar foco, conexión o visibilidad. No recarga todo Inicio ni vuelve a consultar todas sus métricas. Evita peticiones simultáneas y pausa oculto/sin conexión. En fallo conserva la última lectura con aviso.
- En cliente nuevo se elige Virtual o Presencial. La frase puede preseleccionar la modalidad explícita; si no la dice, el formulario pregunta. Presencial exige dirección o enlace, visible en el historial, detalle y tarjetas; se envía como `location` de Google sin solicitar Meet. Virtual mantiene Meet.
- No hay migración: reutiliza `marca_reuniones.modalidad` y `lugar_enlace`. Conserva contactos, notas, invitados y deduplicación por solicitud; los reintentos anteriores siguen siendo compatibles.
- Editar el horario presencial conserva la ubicación. No se convierten URLs de Maps en enlaces de Meet. Los accesos directos validan HTTPS y host de Meet; direcciones escritas se abren como búsqueda en Maps.

## Verificación

- Pruebas puras y de servicios con proveedores simulados: formulario/payload, modalidad, dirección requerida, Google sin conferencia para presencial, persistencia previa a invitación, doble envío y reintentos, edición sin perder dirección, aislamiento y autorización de API.
- Tarjetas: fechas Lima, en curso, canceladas/terminadas, enlaces seguros, deduplicación y permisos anteriores. Regresión de calendario de marcas.
- UI real en Chrome aislado (390 y 1280 px), sin sesiones personales ni invitaciones reales: selección de modalidad, ubicación obligatoria, enlaces directos, refresco y ausencia de desborde horizontal.
- Evidencia local: `output/inicio-meet-presencial-nov30` en la carpeta principal del proyecto.

No se crearon reuniones ni se enviaron correos a clientes durante la verificación. No se entró en la cuenta de Ailyn ni de Pedro.
