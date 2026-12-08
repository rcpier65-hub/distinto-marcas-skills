import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { strategyDB } from "@/lib/estrategia/db";
import { mediaSignature } from "@/lib/ads/automation";
import { serveMedia } from "@/lib/creative-review/media";
import { createServiceClient } from "@/lib/supabase/service";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const id = z.uuid().parse((await params).id),
      q = new URL(req.url).searchParams;
    const expires = Number(q.get("expires")),
      signature = q.get("signature") || "";
    if (
      !Number.isFinite(expires) ||
      expires < Date.now() ||
      expires > Date.now() + 46 * 60000 ||
      !/^[a-f0-9]{64}$/.test(signature)
    )
      return new Response(null, { status: 404 });
    const { rows } = await strategyDB().query(
      `SELECT j.fingerprint,j.publicacion_id,p.video_con_musica_url,p.video_sin_musica_url,f.storage_path FROM ads_automation_jobs j JOIN ads_automation_plans a ON a.id=j.plan_id JOIN publicaciones p ON p.id=j.publicacion_id AND p.marca_id=a.marca_id JOIN ads_content_state s ON s.publicacion_id=p.id AND s.fingerprint=j.fingerprint AND s.approved_fingerprint=j.fingerprint LEFT JOIN ads_files f ON f.publicacion_id=p.id AND f.marca_id=p.marca_id WHERE j.id=$1 AND a.enabled=true AND p.editado=true AND (p.video_aprobado=true OR p.aprobado_cliente_at IS NOT NULL) AND p.archived_at IS NULL AND p.estado<>'archivado' AND EXISTS(SELECT 1 FROM unnest(p.objetivos) o WHERE lower(trim(o)) IN ('ads','anuncio'))`,
      [id],
    );
    const v = rows[0];
    if (
      !v ||
      !timingSafeEqual(
        Buffer.from(signature, "hex"),
        Buffer.from(mediaSignature(id, v.fingerprint, expires), "hex"),
      )
    )
      return new Response(null, { status: 404 });
    let url = v.video_con_musica_url || v.video_sin_musica_url;
    const owned=(await strategyDB().query("SELECT id FROM ads_files WHERE publicacion_id=$1 AND storage_path=$2",[v.publicacion_id,v.storage_path])).rows[0];
    const origin=process.env.META_MCP_ORIGIN || "https://app.distintostudio.com";
    if (v.storage_path && owned && url===`${origin}/api/ads/media/${owned.id}`) {
      const { data, error } = await createServiceClient()
        .storage.from("ads-videos")
        .createSignedUrl(v.storage_path, 120);
      if (error || !data) return new Response(null, { status: 502 });
      url = data.signedUrl;
    }
    const response = await serveMedia(
      { url, publicacion_id: v.publicacion_id },
      req,
    );
    const type = response.headers.get("Content-Type") || "";
    if (
      !type.startsWith("video/") &&
      !type.startsWith("application/octet-stream")
    ) {
      await response.body?.cancel();
      return new Response(null, { status: 415 });
    }
    return response;
  } catch {
    return new Response(null, { status: 404 });
  }
}
