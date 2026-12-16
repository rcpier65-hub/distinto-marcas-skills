-- Cambios en Meta que el asistente de Ads preparó y que pueden gastar o borrar: esperan a que
-- Pedro responda «Aprobar CODIGO» en la misma conversación. Solo servidor (RLS sin políticas).
CREATE TABLE IF NOT EXISTS agente_meta_pendiente (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL CHECK (codigo ~ '^[A-Z0-9]{5}$'),
  conversacion_id uuid NOT NULL REFERENCES agente_conversacion(id) ON DELETE CASCADE,
  marca_id uuid NOT NULL REFERENCES marcas(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  herramienta text NOT NULL CHECK (herramienta ~ '^ads_[a-z0-9_]+$'),
  args jsonb NOT NULL,
  resumen text NOT NULL DEFAULT '',
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','ejecutando','hecho','error')),
  resultado jsonb,
  creado timestamptz NOT NULL DEFAULT now(),
  ejecutado timestamptz
);
CREATE INDEX IF NOT EXISTS agente_meta_pendiente_conv ON agente_meta_pendiente (conversacion_id, codigo);
ALTER TABLE agente_meta_pendiente ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON agente_meta_pendiente FROM anon, authenticated;

-- Objetos de Meta (campañas, conjuntos, anuncios, creativos) que el asistente creó para una marca,
-- para reconocerlos aunque sigan en borrador y Meta aún no los muestre.
CREATE TABLE IF NOT EXISTS agente_meta_objeto (
  marca_id uuid NOT NULL REFERENCES marcas(id) ON DELETE CASCADE,
  objeto_id text NOT NULL CHECK (objeto_id ~ '^[0-9]{5,25}$'),
  creado timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (marca_id, objeto_id)
);
ALTER TABLE agente_meta_objeto ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON agente_meta_objeto FROM anon, authenticated;
