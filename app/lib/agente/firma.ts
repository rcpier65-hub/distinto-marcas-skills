import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Firma corta que la app le da al motor para UNA respuesta: quién escribe, en qué módulo,
// qué marca y qué conversación. Las herramientas la verifican y vuelven a revisar permisos.
export type Firma = {
  u: string; // auth user id
  m: string; // módulo
  b: string | null; // marca id
  s: string | null; // marca slug
  r: string; // ref del módulo (p. ej. id de nota)
  c: string; // conversación
  x: number; // vence (ms)
};
function clave() {
  const s = process.env.ADS_AGENT_SECRET;
  if (!s) throw new Error("Agente sin configurar");
  return createHmac("sha256", s).update("agente-mcp-v1").digest();
}
export function firmar(f: Omit<Firma, "x">, minutos = 12) {
  const data = Buffer.from(
    JSON.stringify({ ...f, x: Date.now() + minutos * 60000 }),
  ).toString("base64url");
  const sig = createHmac("sha256", clave()).update(data).digest("base64url");
  return `${data}.${sig}`;
}
export function verificar(token: string): Firma | null {
  const [data, sig] = token.split(".");
  if (!data || !sig) return null;
  const esperado = createHmac("sha256", clave()).update(data).digest();
  const dado = Buffer.from(sig, "base64url");
  if (dado.length !== esperado.length || !timingSafeEqual(dado, esperado))
    return null;
  try {
    const f = JSON.parse(Buffer.from(data, "base64url").toString()) as Firma;
    return f.x > Date.now() ? f : null;
  } catch {
    return null;
  }
}
