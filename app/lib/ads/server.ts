import "server-only";
import {
  actor,
  brandAccess,
  StrategyError,
  type Actor,
} from "@/lib/estrategia/access";
import { strategyDB, transaction } from "@/lib/estrategia/db";
import { adsSource } from "./sources";
import { scopeBrandSnapshot } from "./brand-scope";
import { leer360 } from "@/lib/oral-beauty/sync";
import { shopifyConfigurado } from "@/lib/integrations/shopify";
import {
  settingsSchema,
  safeLink,
  type Content,
  type Range,
  type Snapshot,
  type Settings,
} from "./model";
import { readMeta } from "./meta";
import { attachCommerce } from "./shopify";
export async function adsActor(req?: Request) {
  if (req && req.method !== "GET") {
    const o = req.headers.get("origin");
    let valid = false;
    try {
      valid =
        !!o &&
        new URL(o).host === (req.headers.get("host") || new URL(req.url).host);
    } catch {}
    if (!valid) throw new StrategyError("Origen no permitido", 403);
  }
  const a = await actor(req);
  if (
    a.client ||
    !a.canViewReports ||
    (a.permisos.marcas?.acceso !== true && !a.access.owner)
  )
    throw new StrategyError(
      "Necesitas permiso de Marcas y Métricas para entrar a Ads.",
      403,
    );
  return a;
}
export function manager(a: Actor) {
  if (!a.manager)
    throw new StrategyError("Solo gerencia puede configurar Ads.", 403);
}
export async function brands(a: Actor) {
  const { rows } = await strategyDB().query(
    `SELECT m.id,m.slug,m.nombre,m.emoji_marca,m.logo_url,b.ad_account_id FROM marcas m LEFT JOIN meta_brand_accounts b ON b.marca_id=m.id WHERE m.activa=true AND ($1::uuid[] IS NULL OR m.id=ANY($1::uuid[])) ORDER BY m.nombre`,
    [a.brands],
  );
  return rows as {
    id: string;
    slug: string;
    nombre: string;
    emoji_marca: string | null;
    logo_url: string | null;
    ad_account_id: string | null;
  }[];
}
export async function content(brandId: string): Promise<Content[]> {
  const { rows } = await strategyDB().query(
    `SELECT p.id,p.nombre,p.editado,p.video_aprobado,p.aprobado_cliente_at,p.video_con_musica_url,p.video_sin_musica_url,p.portada_editada_url,p.created_at,s.fingerprint,s.approved_fingerprint,s.stage,s.ad_id,s.target_campaign_id,s.selected_fingerprint
 FROM publicaciones p JOIN ads_content_state s ON s.publicacion_id=p.id
 WHERE p.marca_id=$1 AND p.archived_at IS NULL AND p.estado <> 'archivado'
 AND EXISTS (SELECT 1 FROM unnest(p.objetivos) o WHERE lower(trim(o)) IN ('anuncio','ads','video ads')) ORDER BY p.created_at DESC`,
    [brandId],
  );
  return rows.map((p) => ({
    id: p.id,
    nombre: p.nombre,
    edited: p.editado === true,
    approved: p.video_aprobado === true || !!p.aprobado_cliente_at,
    changed:
      (p.video_aprobado === true || !!p.aprobado_cliente_at) &&
      p.approved_fingerprint !== p.fingerprint,
    url: safeLink(p.video_con_musica_url) || safeLink(p.video_sin_musica_url),
    thumbnail: safeLink(p.portada_editada_url),
    fingerprint: p.fingerprint,
    stage: p.stage,
    createdAt: new Date(p.created_at).toISOString(),
    adId: p.ad_id,
    targetCampaignId: p.target_campaign_id,
    selectedFingerprint: p.selected_fingerprint,
  }));
}
export async function load(a: Actor, slug: string, range: Range, source = "") {
  const b = await brandAccess(a, slug),
    db = strategyDB(),
    sourceData = await adsSource(b.id, source),
    binding = sourceData.selected;
  const [config, cache, items, history, budget, chat, clinic] =
    await Promise.all([
      db.query("SELECT settings,revision FROM ads_settings WHERE marca_id=$1", [
        b.id,
      ]),
      db.query(
        "SELECT data FROM ads_snapshots WHERE marca_id=$1 AND account_id=$2 AND since_date=$3 AND until_date=$4",
        [b.id, binding?.id ?? "", range.since, range.until],
      ),
      content(b.id),
      db.query(
        "SELECT x.id,x.action,x.detail,x.created_at,coalesce(t.nombre,'Equipo') AS actor_name FROM ads_activity x LEFT JOIN team_members t ON t.auth_user_id=x.actor_id WHERE x.marca_id=$1 ORDER BY x.created_at DESC LIMIT 40",
        [b.id],
      ),
      db.query(
        "SELECT presupuesto,moneda FROM pauta_mensual WHERE marca_id=$1 AND mes=$2",
        [b.id, range.until.slice(0, 7)],
      ),
      db.query(
        "SELECT id,prompt,answer,state,created_at FROM ads_chat WHERE marca_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT 20",
        [b.id, a.user.id],
      ),
      slug === "oral-bueaty"
        ? leer360(range.until.slice(0, 7))
        : Promise.resolve(null),
    ]);
  const stored = (cache.rows[0]?.data ?? null) as Snapshot | null;
  const snapshot = stored ? scopeBrandSnapshot(stored, slug) : null;
  const settings = settingsSchema.parse(config.rows[0]?.settings ?? {});
  return {
    sources: sourceData.sources,
    loadedAt: Date.now(),
    brand: b,
    canManage: a.manager,
    binding: binding
      ? {
          accountId: binding.id,
          accountName: binding.name,
        }
      : null,
    range,
    settings,
    revision: config.rows[0]?.revision ?? 0,
    snapshot,
    contents: items,
    activity: history.rows,
    budget:
      budget.rows[0]?.presupuesto == null
        ? null
        : Number(budget.rows[0].presupuesto),
    budgetCurrency: budget.rows[0]?.moneda ?? null,
    chat: chat.rows.reverse(),
    agentReady: !!process.env.ADS_AGENT_URL && !!process.env.ADS_AGENT_SECRET,
    integrations: {
      shopify: slug === "little-joe" && shopifyConfigurado(),
      kommo: false,
      messages: false,
      clinic: clinic
        ? {
            month: clinic.mes,
            at: clinic.embudoGeneradoAt,
            totals: clinic.embudoGeneradoAt
              ? clinic.embudo.reduce(
                  (s, r) => ({
                    appointments: s.appointments + r.cita,
                    attended: s.attended + r.asistio,
                    started: s.started + r.inicio,
                  }),
                  { appointments: 0, attended: 0, started: 0 },
                )
              : null,
          }
        : null,
    },
  };
}
export async function refresh(
  a: Actor,
  slug: string,
  range: Range,
  source = "",
) {
  const b = await brandAccess(a, slug),
    db = strategyDB();
  // Database lease prevents concurrent refreshes from different users/instances.
  const c = await db.connect();
  try {
    const lock = await c.query(
      "SELECT pg_try_advisory_lock(hashtext($1)) AS ok",
      [`ads:${b.id}`],
    );
    if (!lock.rows[0].ok)
      throw new StrategyError("Ya se está consultando esta marca.", 429);
    const recent = await c.query(
      "SELECT updated_at FROM ads_snapshots WHERE marca_id=$1 ORDER BY updated_at DESC LIMIT 1",
      [b.id],
    );
    if (
      recent.rows[0] &&
      Date.now() - new Date(recent.rows[0].updated_at).getTime() < 30000
    )
      throw new StrategyError(
        "Espera 30 segundos entre consultas de Meta.",
        429,
      );
    const data = await readMeta(b.id, range, source);
    if (slug === "little-joe") await attachCommerce(data);
    const current = (await adsSource(b.id, source)).selected;
    if (current?.id !== data.accountId)
      throw new StrategyError(
        "Cambió la cuenta de la marca; vuelve a consultar.",
        409,
      );
    await c.query(
      `INSERT INTO ads_snapshots(marca_id,account_id,since_date,until_date,data) VALUES($1,$2,$3,$4,$5) ON CONFLICT(marca_id,account_id,since_date,until_date) DO UPDATE SET data=EXCLUDED.data,updated_at=now()`,
      [b.id, data.accountId, range.since, range.until, JSON.stringify(data)],
    );
  } finally {
    await c
      .query("SELECT pg_advisory_unlock(hashtext($1))", [`ads:${b.id}`])
      .catch(() => {});
    c.release();
  }
}
export async function saveSettings(
  a: Actor,
  slug: string,
  input: Settings,
  revision: number,
) {
  manager(a);
  const b = await brandAccess(a, slug),
    s = settingsSchema.parse(input);
  await transaction(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `ads-settings:${b.id}`,
    ]);
    const old = await db.query(
      "SELECT revision FROM ads_settings WHERE marca_id=$1",
      [b.id],
    );
    if ((old.rows[0]?.revision ?? 0) !== revision)
      throw new StrategyError(
        "Otra persona cambió las reglas. Actualiza y vuelve a revisar.",
        409,
      );
    await db.query(
      `INSERT INTO ads_settings(marca_id,settings,updated_by) VALUES($1,$2,$3) ON CONFLICT(marca_id) DO UPDATE SET settings=EXCLUDED.settings,revision=ads_settings.revision+1,updated_by=EXCLUDED.updated_by,updated_at=now()`,
      [b.id, JSON.stringify(s), a.user.id],
    );
    await db.query(
      "INSERT INTO ads_activity(marca_id,actor_id,action,detail) VALUES($1,$2,$3,$4)",
      [
        b.id,
        a.user.id,
        "Reglas guardadas",
        JSON.stringify({ ...s, execution: "Sin cambios en Meta" }),
      ],
    );
  });
}
export type Workspace = Awaited<ReturnType<typeof load>>;
export type AdsBrand = Awaited<ReturnType<typeof brands>>[number];
