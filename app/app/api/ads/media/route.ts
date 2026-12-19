import { randomUUID } from "node:crypto";
import { adsActor, manager } from "@/lib/ads/server";
import { brandAccess, failure, StrategyError } from "@/lib/estrategia/access";
import { transaction } from "@/lib/estrategia/db";
import { safeLink } from "@/lib/ads/model";
export const runtime = "nodejs";
export async function POST(req: Request) {
  try {
    const a = await adsActor(req);
    manager(a);
    if (Number(req.headers.get("content-length")) > 53 * 1024 * 1024)
      throw new StrategyError(
        "El video supera 50 MB. Usa un enlace HTTPS.",
        413,
      );
    const data = await req.formData(),
      slug = String(data.get("marca") || ""),
      b = await brandAccess(a, slug);
    const name = String(data.get("nombre") || "").trim(),
      copy = String(data.get("copy") || "").trim(),
      file = data.get("file"),
      link = String(data.get("url") || "").trim();
    if (!name || name.length > 200 || copy.length > 10000)
      throw new StrategyError("Revisa el nombre y el copy.");
    const hasFile = file instanceof File && file.size > 0;
    if (hasFile && link)
      throw new StrategyError("Elige un archivo o un enlace, no ambos.");
    if (!hasFile && !safeLink(link))
      throw new StrategyError(
        "Selecciona un video o pega un enlace HTTPS válido.",
      );
    const id = randomUUID(),
      pubId = randomUUID();
    let path: string | null = null,
      url = safeLink(link),
      mime = "";
    if (hasFile) {
      if (file.size > 52428800)
        throw new StrategyError("El video supera 50 MB.", 413);
      const head = Buffer.from(await file.slice(0, 32).arrayBuffer());
      const iso = head.subarray(4, 8).toString() === "ftyp",
        webm = head
          .subarray(0, 4)
          .equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
      if (!iso && !webm)
        throw new StrategyError(
          "El archivo no es un video MP4, MOV o WebM válido.",
        );
      mime = webm
        ? "video/webm"
        : head.subarray(8, 12).toString() === "qt  "
          ? "video/quicktime"
          : "video/mp4";
      path = `${b.id}/${id}.${webm ? "webm" : mime === "video/quicktime" ? "mov" : "mp4"}`;
      const { error } = await a.service.storage
        .from("ads-videos")
        .upload(path, file, { contentType: mime, upsert: false });
      if (error)
        throw new StrategyError("No se pudo subir el video. Reintenta.", 502);
      // Fixed configured origin, never a caller-provided Host.
      url = `${process.env.META_MCP_ORIGIN || "https://app.distintostudio.com"}/api/ads/media/${id}`;
    }
    try {
      await transaction(async (db) => {
        await db.query(
          `INSERT INTO publicaciones(id,marca_id,nombre,copy,objetivos,tipo_contenido,estado,editado,editado_at,video_con_musica_url,video_aprobado,created_by) VALUES($1,$2,$3,$4,ARRAY['Video Ads'],ARRAY['REEL'],'aprobar',true,now(),$5,false,$6)`,
          [pubId, b.id, name, copy || null, url, a.user.id],
        );
        if (path)
          await db.query(
            "INSERT INTO ads_files(id,marca_id,publicacion_id,storage_path,mime,name) VALUES($1,$2,$3,$4,$5,$6)",
            [id, b.id, pubId, path, mime, name],
          );
        await db.query(
          "INSERT INTO ads_activity(marca_id,actor_id,action,detail) VALUES($1,$2,$3,$4)",
          [
            b.id,
            a.user.id,
            "Video agregado",
            JSON.stringify({ contentId: pubId, name }),
          ],
        );
      });
    } catch (e) {
      if (path) await a.service.storage.from("ads-videos").remove([path]);
      throw e;
    }
    return Response.json({ ok: true, id: pubId });
  } catch (e) {
    return failure(e);
  }
}
