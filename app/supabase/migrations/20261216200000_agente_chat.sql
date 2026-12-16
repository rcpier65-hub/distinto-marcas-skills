-- Chat de agente común para todos los módulos (Ads, Notas, …): varias conversaciones,
-- pasos en vivo, adjuntos y configuración por marca. Solo se lee/escribe desde el servidor
-- (conexión directa); RLS sin políticas = PostgREST no lo expone.
CREATE TABLE IF NOT EXISTS agente_conversacion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  marca_id uuid REFERENCES marcas(id) ON DELETE CASCADE,
  modulo text NOT NULL CHECK (modulo ~ '^[a-z_]{2,30}$'),
  ref text NOT NULL DEFAULT '',
  titulo text NOT NULL DEFAULT 'Conversación nueva',
  archivada boolean NOT NULL DEFAULT false,
  creada timestamptz NOT NULL DEFAULT now(),
  actualizada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agente_conversacion_lista
  ON agente_conversacion (user_id, modulo, marca_id, ref, actualizada DESC);

CREATE TABLE IF NOT EXISTS agente_mensaje (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversacion_id uuid NOT NULL REFERENCES agente_conversacion(id) ON DELETE CASCADE,
  rol text NOT NULL CHECK (rol IN ('user','assistant')),
  texto text NOT NULL DEFAULT '',
  pasos jsonb NOT NULL DEFAULT '[]',
  contexto jsonb,
  estado text NOT NULL DEFAULT 'listo' CHECK (estado IN ('pendiente','listo','error','detenido')),
  costo numeric,
  creado timestamptz NOT NULL DEFAULT now(),
  terminado timestamptz
);
CREATE INDEX IF NOT EXISTS agente_mensaje_conv ON agente_mensaje (conversacion_id, creado);

CREATE TABLE IF NOT EXISTS agente_adjunto (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mensaje_id uuid NOT NULL REFERENCES agente_mensaje(id) ON DELETE CASCADE,
  nombre text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('image/png','image/jpeg','image/webp','image/gif','application/pdf')),
  tamano integer NOT NULL CHECK (tamano <= 8000000),
  datos bytea NOT NULL,
  creado timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agente_adjunto_msg ON agente_adjunto (mensaje_id);

CREATE TABLE IF NOT EXISTS agente_config (
  modulo text NOT NULL,
  marca_id uuid REFERENCES marcas(id) ON DELETE CASCADE,
  instrucciones text NOT NULL DEFAULT '',
  modelo text NOT NULL DEFAULT 'sonnet' CHECK (modelo IN ('sonnet','opus','haiku')),
  actualizado_por uuid,
  actualizado timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS agente_config_uno
  ON agente_config (modulo, coalesce(marca_id, '00000000-0000-0000-0000-000000000000'::uuid));

ALTER TABLE agente_conversacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE agente_mensaje ENABLE ROW LEVEL SECURITY;
ALTER TABLE agente_adjunto ENABLE ROW LEVEL SECURITY;
ALTER TABLE agente_config ENABLE ROW LEVEL SECURITY;

-- El historial del asistente Ads de antes pasa a una conversación «Historial anterior» por marca y usuario.
INSERT INTO agente_conversacion (id, user_id, marca_id, modulo, titulo, creada, actualizada)
SELECT gen_random_uuid(), c.user_id, c.marca_id, 'ads', 'Historial anterior', min(c.created_at), max(c.created_at)
FROM ads_chat c
WHERE NOT EXISTS (SELECT 1 FROM agente_conversacion x WHERE x.modulo='ads' AND x.titulo='Historial anterior' AND x.user_id=c.user_id AND x.marca_id=c.marca_id)
GROUP BY c.user_id, c.marca_id;
INSERT INTO agente_mensaje (conversacion_id, rol, texto, estado, creado, terminado)
SELECT v.id, x.rol, x.texto, 'listo', x.creado, x.creado
FROM ads_chat c
JOIN agente_conversacion v ON v.modulo='ads' AND v.titulo='Historial anterior' AND v.user_id=c.user_id AND v.marca_id=c.marca_id
CROSS JOIN LATERAL (VALUES ('user', c.prompt, c.created_at), ('assistant', c.answer, c.created_at + interval '1 second')) AS x(rol, texto, creado)
WHERE c.state='ready' AND c.answer IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM agente_mensaje m WHERE m.conversacion_id=v.id);
