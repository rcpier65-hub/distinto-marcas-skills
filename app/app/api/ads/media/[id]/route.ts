import { z } from "zod";
import {
  actor,
  brandAccess,
  failure,
  StrategyError,
} from "@/lib/estrategia/access";
import { strategyDB } from "@/lib/estrategia/db";
export const runtime = "nodejs";
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    z.uuid().parse(id);
    const a = await actor(req);
    const { rows } = await strategyDB().query(
        "SELECT f.storage_path,f.marca_id,m.slug FROM ads_files f JOIN marcas m ON m.id=f.marca_id WHERE f.id=$1 AND m.activa=true",
        [id],
      ),
      f = rows[0];
    if (!f) throw new StrategyError("Video no encontrado", 404);
    if (a.client) {
      if (!a.clientBrands.some((b) => b.marca_id === f.marca_id))
        throw new StrategyError("Video no encontrado", 404);
    } else await brandAccess(a, f.slug);
    const { data, error } = await a.service.storage
      .from("ads-videos")
      .createSignedUrl(f.storage_path, 90);
    if (error || !data?.signedUrl)
      throw new StrategyError("No se pudo abrir el video.", 502);
    return new Response(null, {
      status: 302,
      headers: {
        Location: data.signedUrl,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return failure(e);
  }
}
