# Reuniones con clientes nuevos — 30 de noviembre de 2026

Base de producción verificada: f29b2fa. Rama codex/reuniones-clientes-nuevos-nov30,
checkout ailyn-calendario-work; conserva el arreglo del calendario de Ailyn.

## Uso

En el asistente de Inicio/Calendario, elegir «Reunión con cliente nuevo» o escribir
«agenda reunión con cliente nuevo para el 8 de diciembre a las 3pm». Completar
nombre y correo; empresa, teléfono y notas son opcionales. Revisar fecha, hora,
asunto e invitados, y pulsar «Confirmar y enviar». Las notas se incluyen en la
invitación. El acceso «Historial de clientes nuevos» muestra las reuniones,
incluidas las canceladas, con el contacto y sus notas.

## Implementación

- No crea una marca ficticia ni toma los correos de marcas existentes.
- Reutiliza marca_reuniones con marca_id nullable y cliente_nuevo JSONB; constraint
  exclusivo marca/contacto. Mantiene RLS: clientes de una marca no leen prospectos.
- Sesión + calendario.schedule para crear; calendario.view para historial;
  calendario.manage para editar/cancelar. No cambia permisos de miembros.
- Registra solicitud antes de Google. UUID estable, lock PostgreSQL por solicitud,
  huella de contenido/autor y Google event ID determinista evitan duplicados ante
  doble clic, timeout o reintento. Google 409 recupera el evento ya existente.
- Fallo de envío deja invitación pendiente en historial y conserva el formulario.
  Reintentar en la misma tarjeta; cambiar datos de una solicitud ya persistida
  requiere revisarla primero. Cancelación comparte lock y conserva el registro.
- No permite convertir prospectos en grabaciones (estas requieren una marca).
- Meet puede tardar en aparecer: el calendario incorpora el enlace desde Google
  cuando está disponible. No hay nuevos servicios de pago ni credenciales.

## Verificación

- test-clientes-nuevos.mjs: parser sin marca aun si IA elige una, validación,
  persistencia anterior al envío, fallos de BD/Google, concurrencia, ID estable,
  reintentos, cancelación y recuperación Google 409. Todos los proveedores simulados.
- test-clientes-nuevos-ui.cjs: componente real en navegador aislado, móvil 390 px
  y escritorio; selección automática/manual, contacto obligatorio, destinatarios,
  refresco y cambio a grabación. Sin login ni invitaciones reales.
- Regresiones test-inicio-reuniones.mjs y test-brand-calendar.mjs.
- Migración ensayada en transacción con ROLLBACK: constraint y RLS comprobados;
  ningún registro de prueba permanece. No se usaron sesiones de Ailyn ni Pedro.
- Captura móvil y logs: output/clientes-nuevos-nov30 (carpeta de trabajo principal).

## Publicación verificada

Producción https://app.distintostudio.com/api/version = 908e463
(commit 908e463f44e3c62120d359b7512283dcc287073a). Compilación y TypeScript
aprobados; lint afectado aprobado. Migración aplicada y comprobada: 66 reuniones
existentes, cero citas nuevas o registros de QA creados durante la entrega.

Compilación local y candidato privado en el VPS, sobre la imagen vigente f29b2fa;
sin instalar dependencias ni cambiar archivos públicos. Se conservó el archivo
fuente del commit y la compilación en /docker/distinto-agencia/clientes-908e463.
Se revalidaron versión e imagen activa antes de la promoción. docker-compose.yml
y app.env conservaron sus SHA-256. Imagen previa de recuperación:
distinto-agencia:before-clientes-f29b2fa. El candidato temporal fue eliminado.

Comprobación en candidato y dominio público: versión, login, redirects de Inicio,
Calendario e Historial sin sesión, API 401 y recursos nuevos entregados por HTTP.
No se inició sesión como Ailyn/Pedro ni se mandaron correos de prueba. El envío
Google se verificó con proveedores simulados, incluida recuperación de duplicados;
no se ejecutó un envío real de punta a punta en producción.

Recargar el calendario para recibir los recursos y acciones nuevos. Consultar
nuevamente /api/version antes de cualquier trabajo posterior.
