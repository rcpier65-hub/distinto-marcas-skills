import { verificar } from "@/lib/agente/firma";
import { herramientasDe, usar, esquema } from "@/lib/agente/herramientas";
export const runtime = "nodejs";

// Puerta MCP (JSON-RPC por HTTP) por donde el motor usa las herramientas de la app. Solo con
// la firma de una respuesta en curso; cada herramienta vuelve a revisar los permisos de quien escribe.
type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> };
const ok = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id, result });
export async function POST(req: Request) {
  const f = verificar((req.headers.get("authorization") || "").replace(/^Bearer /, ""));
  if (!f) return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "unauthorized" } }, { status: 401 });
  let m: Rpc;
  try { m = await req.json(); } catch { return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse" } }, { status: 400 }); }
  if (m.id === undefined || m.id === null) return new Response(null, { status: 202 });
  if (m.method === "initialize")
    return Response.json(ok(m.id, { protocolVersion: (m.params?.protocolVersion as string) || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "distinto", version: "1" } }));
  if (m.method === "ping") return Response.json(ok(m.id, {}));
  if (m.method === "tools/list")
    return Response.json(ok(m.id, { tools: herramientasDe(f.m, !!f.s).map((h) => ({ name: h.nombre, description: h.descripcion, inputSchema: esquema(h) })) }));
  if (m.method === "tools/call") {
    const nombre = String(m.params?.name || "");
    try {
      const r = await usar(f, nombre, m.params?.arguments);
      const texto = JSON.stringify(r);
      return Response.json(ok(m.id, { content: [{ type: "text", text: texto.length > 90000 ? texto.slice(0, 90000) + "…(recortado)" : texto }] }));
    } catch (e) {
      return Response.json(ok(m.id, { isError: true, content: [{ type: "text", text: (e as Error).message || "No se pudo" }] }));
    }
  }
  return Response.json({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "method not found" } });
}
