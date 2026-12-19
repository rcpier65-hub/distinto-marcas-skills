import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHmac } from "node:crypto";
import { strategyDB, transaction } from "@/lib/estrategia/db";
import { StrategyError, type Actor } from "@/lib/estrategia/access";
import { brandBinding } from "@/lib/meta-mcp/server";
import { createServiceClient } from "@/lib/supabase/service";
import { loadTaskAccess } from "@/lib/tareas/access-server";
import {
  automationSchema,
  relativeDecisions,
  ELEGIBLE_SQL,
  fijarDesde,
  avisosAnuncio,
  costoReferencia,
  type AutomationConfig,
  type Revision,
} from "./automation-model";
import { revisarCreativo } from "./revisor";
import { avisar } from "./avisos";
import {
  validateAutomation,
  metaOperation,
  readEntity,
  readVideo,
  newCreative,
  liveSamples,
  alertReadings,
  type Context,
} from "./automation-meta";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
export async function executionPermission() {
  const r = await strategyDB().query(
    "SELECT scopes FROM meta_agency_connection WHERE id=true",
  );
  return (r.rows[0]?.scopes || []).includes("ads_management");
}
const realProvider = {
  executionPermission,
  validateAutomation,
  metaOperation,
  readEntity,
  readVideo,
  liveSamples,
  alertReadings,
  revisar: revisarCreativo,
};
export type AutomationProvider = typeof realProvider;
const providers = new AsyncLocalStorage<Partial<AutomationProvider>>();
// Las pruebas pueden pasar solo parte del proveedor; lo que falte usa el real.
const provider = (): AutomationProvider => ({
  ...realProvider,
  ...(providers.getStore() || {}),
});
export type Plan = {
  id: string;
  marca_id: string;
  account_id: string;
  config: AutomationConfig;
  context: Context;
  enabled: boolean;
  revision: number;
  authorized_by: string;
  last_run_at: string | null;
  last_result: Row | null;
};
export async function automationState(brandId: string) {
  const { rows } = await strategyDB().query<Plan>(
    "SELECT * FROM ads_automation_plans WHERE marca_id=$1",
    [brandId],
  );
  const plan = rows[0] || null;
  const jobs = plan
    ? (
        await strategyDB().query(
          "SELECT j.id,p.nombre,j.state,j.ad_id,j.promoted_ad_id,j.detail,j.created_at,j.updated_at FROM ads_automation_jobs j JOIN publicaciones p ON p.id=j.publicacion_id WHERE j.plan_id=$1 ORDER BY j.created_at DESC LIMIT 40",
          [plan.id],
        )
      ).rows
    : [];
  return { plan, jobs };
}
export async function saveAutomation(
  a: Actor,
  brandId: string,
  input: AutomationConfig,
  enabled: boolean,
  revision: number,
) {
  const config = automationSchema.parse(input);
  const { context } = await validateAutomation(brandId, config);
  return transaction(async (db) => {
    const lock = await db.query(
      "SELECT pg_try_advisory_xact_lock(hashtext($1)) ok",
      [`ads-execution:${brandId}`],
    );
    if (!lock.rows[0].ok)
      throw new StrategyError(
        "Hay una revisión en curso. Espera a que termine.",
        409,
      );
    const old = (
      await db.query<Plan>(
        "SELECT * FROM ads_automation_plans WHERE marca_id=$1 FOR UPDATE",
        [brandId],
      )
    ).rows[0];
    if ((old?.revision || 0) !== revision)
      throw new StrategyError(
        "La configuración cambió. Actualiza primero.",
        409,
      );
    config.desde = fijarDesde(config, enabled, old || null);
    if (old && old.context.signature !== context.signature) {
      const exists = await db.query(
        "SELECT 1 FROM ads_automation_jobs WHERE plan_id=$1 LIMIT 1",
        [old.id],
      );
      if (exists.rowCount)
        throw new StrategyError(
          "Este flujo ya tiene anuncios vinculados. Conserva sus destinos para mantener el historial; pausa la automatización para revisarlo.",
          409,
        );
    }
    const r = await db.query<Plan>(
      `INSERT INTO ads_automation_plans(marca_id,account_id,config,context,enabled,authorized_by) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(marca_id) DO UPDATE SET config=EXCLUDED.config,context=EXCLUDED.context,enabled=EXCLUDED.enabled,revision=ads_automation_plans.revision+1,authorized_by=EXCLUDED.authorized_by,updated_at=now() RETURNING *`,
      [brandId, context.accountId, config, context, enabled, a.user.id],
    );
    await db.query(
      "INSERT INTO ads_activity(marca_id,actor_id,action,detail) VALUES($1,$2,$3,$4)",
      [
        brandId,
        a.user.id,
        enabled ? "Automatización autorizada" : "Automatización guardada",
        {
          config,
          context,
          budget:
            "Conserva los presupuestos existentes. No aumenta ni crea presupuestos.",
        },
      ],
    );
    return r.rows[0];
  });
}
export async function stopAutomation(brandId: string) {
  // Emergency switch is immediate; every remote write rechecks it.
  await strategyDB().query(
    "UPDATE ads_automation_plans SET enabled=false,revision=revision+1,updated_at=now() WHERE marca_id=$1",
    [brandId],
  );
}
async function authorized(plan: Plan) {
  const db = strategyDB();
  const live = (
    await db.query(
      "SELECT enabled,revision FROM ads_automation_plans WHERE id=$1",
      [plan.id],
    )
  ).rows[0];
  if (!live?.enabled || live.revision !== plan.revision)
    throw new StrategyError("Automatización detenida o modificada.", 409);
  const binding = await brandBinding(plan.marca_id);
  if (
    binding?.ad_account_id !== plan.account_id ||
    binding.facebook_page_id !== plan.context.pageId ||
    binding.instagram_user_id !== plan.context.instagramId
  )
    throw new StrategyError(
      "Cambió la conexión de la marca. Revisa la automatización.",
      409,
    );
  const access = await loadTaskAccess(
    createServiceClient(),
    plan.authorized_by,
  );
  const team = (
    await db.query(
      "SELECT marcas_acceso FROM team_members WHERE auth_user_id=$1 AND activo=true",
      [plan.authorized_by],
    )
  ).rows[0];
  if (
    !team ||
    !(
      access.access.owner ||
      ["director", "admin"].includes(access.member?.rol_base)
    ) ||
    (!access.access.owner &&
      (access.permisos.marcas?.acceso !== true ||
        (team.marcas_acceso && !team.marcas_acceso.includes(plan.marca_id))))
  )
    throw new StrategyError(
      "El responsable ya no tiene permiso para automatizar esta marca.",
      403,
    );
}
async function eligible(job: Row, brandId: string) {
  const { rows } = await strategyDB().query(
    `SELECT p.id,p.nombre,p.copy,p.estado,coalesce(nullif(p.video_con_musica_url,''),p.video_sin_musica_url) url FROM publicaciones p JOIN ads_content_state s ON s.publicacion_id=p.id JOIN ads_automation_plans a ON a.marca_id=p.marca_id WHERE p.id=$1 AND p.marca_id=$2 AND s.fingerprint=$3 AND ${ELEGIBLE_SQL}`,
    [job.publicacion_id, brandId, job.fingerprint],
  );
  if (!rows[0]?.url)
    throw new StrategyError(
      "El video ya no cumple el estado elegido, cambió después de entrar o le falta el enlace del video.",
      409,
    );
  return rows[0] as Row;
}
export function mediaSignature(
  jobId: string,
  fingerprint: string,
  expires: number,
) {
  if (!process.env.CRON_SECRET)
    throw new StrategyError("Falta la configuración privada del motor.", 503);
  return createHmac("sha256", process.env.CRON_SECRET)
    .update(`ads-media-v1:${jobId}:${fingerprint}:${expires}`)
    .digest("hex");
}
function mediaUrl(job: Row) {
  const expires = Date.now() + 45 * 60000;
  const origin =
    process.env.META_MCP_ORIGIN || "https://app.distintostudio.com";
  return `${origin}/api/ads/automation/media/${job.id}?expires=${expires}&signature=${mediaSignature(job.id, job.fingerprint, expires)}`;
}
function remoteId(result: Row, kind: "video" | "ad") {
  const candidates =
    kind === "video"
      ? [
          result.video_id,
          result.id,
          result.video?.id,
          result.ad_video?.id,
          result.data?.video_id,
          result.data?.id,
        ]
      : [
          result.ad_id,
          result.id,
          result.ad?.id,
          result.data?.ad_id,
          result.data?.id,
        ];
  const id = candidates.find((x) => typeof x === "string" && /^\d+$/.test(x));
  if (!id)
    throw new Error(
      "Meta no confirmó el identificador. Revisar antes de reintentar.",
    );
  return id as string;
}
async function writeOnce(
  plan: Plan,
  job: Row,
  kind: string,
  tool: string,
  args: Row,
) {
  await authorized(plan);
  await eligible(job, plan.marca_id);
  const db = strategyDB();
  const inserted = await db.query(
    "INSERT INTO ads_automation_operations(job_id,kind) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id",
    [job.id, kind],
  );
  if (!inserted.rowCount) {
    const existing = (
      await db.query(
        "SELECT state,result FROM ads_automation_operations WHERE job_id=$1 AND kind=$2",
        [job.id, kind],
      )
    ).rows[0];
    if (existing.state === "done") return existing.result as Row;
    throw new StrategyError(
      "Hay una operación sin confirmación de Meta. Se bloqueó el reintento para evitar anuncios duplicados; revisa Actividad y Meta.",
      409,
    );
  }
  // The intent is durable BEFORE network I/O. Ambiguous errors never get blind retries.
  try {
    const result = await provider().metaOperation(plan.account_id, tool, args);
    const saved: Row = {};
    if (kind === "upload") saved.video_id = remoteId(result, "video");
    if (kind === "create" || kind === "promote")
      saved.ad_id = remoteId(result, "ad");
    for (const k of [
      "status",
      "is_draft",
      "entity_id",
      "publish_as_active_applied",
    ])
      if (result[k] !== undefined) saved[k] = result[k];
    await db.query(
      "UPDATE ads_automation_operations SET state='done',result=$3 WHERE job_id=$1 AND kind=$2",
      [job.id, kind, saved],
    );
    await db.query(
      "INSERT INTO ads_activity(marca_id,actor_id,action,detail) VALUES($1,$2,$3,$4)",
      [
        plan.marca_id,
        plan.authorized_by,
        `Motor Ads · ${kind}`,
        { jobId: job.id, tool, ...saved, budgetChanged: false },
      ],
    );
    return saved;
  } catch {
    await db.query(
      "UPDATE ads_automation_operations SET state='uncertain' WHERE job_id=$1 AND kind=$2",
      [job.id, kind],
    );
    throw new StrategyError(
      "Meta no confirmó la operación. Se requiere revisar el historial en Meta antes de repetirla; no se reintentará automáticamente.",
      502,
    );
  }
}
async function update(job: Row, patch: Row) {
  const keys = Object.keys(patch);
  if (
    keys.some(
      (k) =>
        ![
          "state",
          "detail",
          "video_id",
          "creative_id",
          "ad_id",
          "promoted_ad_id",
          "last_action_at",
          "revision",
        ].includes(k),
    )
  )
    throw new Error("Campo inválido");
  await strategyDB().query(
    `UPDATE ads_automation_jobs SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(",")},updated_at=now() WHERE id=$1`,
    [job.id, ...Object.values(patch)],
  );
  Object.assign(job, patch);
}
async function verifyAd(plan: Plan, id: string, adsetId: string) {
  const a = await provider().readEntity(id);
  if (
    a.account_id !== plan.account_id ||
    a.adset_id !== adsetId ||
    a.creative?.object_story_spec?.page_id !== plan.context.pageId
  )
    throw new StrategyError(
      "El anuncio no coincide con el destino autorizado.",
      409,
    );
  return a;
}
async function advance(plan: Plan, job: Row, creative: Row) {
  const item = await eligible(job, plan.marca_id),
    ctx = plan.context;
  if (!job.video_id) {
    const r = await writeOnce(
      plan,
      job,
      "upload",
      "ads_creative_upload_media",
      {
        upload_source: "URL",
        media_type: "VIDEO",
        media_url: mediaUrl(job),
        name: `Distinto ${job.id} · ${item.nombre}`,
      },
    );
    await update(job, {
      video_id: r.video_id,
      state: "processing",
      detail: "Meta está procesando el video.",
    });
    return;
  }
  if (!job.ad_id) {
    const video = await provider().readVideo(job.video_id);
    if (video.status?.video_status !== "ready") {
      if (
        ["error", "upload_failed", "expired"].includes(
          video.status?.video_status,
        )
      )
        throw new StrategyError(
          "Meta no pudo procesar el video. Revisa el archivo.",
          422,
        );
      return;
    }
    if (!video.picture)
      throw new StrategyError(
        "Meta todavía no tiene portada para el video.",
        409,
      );
    // El agente de Ads revisa copy, título y botón antes de crear el anuncio (una vez por video).
    if (!job.revision && plan.config.revisarCopy) {
      let rev: Revision;
      try {
        rev = await provider().revisar({
          marcaId: plan.marca_id,
          nombre: item.nombre,
          copy: item.copy,
          destino: ctx.test.destination,
          objetivo: ctx.test.goal,
          ctaActual:
            creative.object_story_spec?.video_data?.call_to_action?.type ||
            null,
          imagen: video.picture,
        });
      } catch (e) {
        if (e instanceof StrategyError && e.status === 429) return;
        throw e;
      }
      await update(job, {
        revision: rev,
        detail: "Copy, título y botón revisados por el agente de Ads.",
      });
    }
    const rev = (job.revision as Revision | null) || null;
    const r = await writeOnce(plan, job, "create", "ads_create_ad", {
      ad_set_id: ctx.test.id,
      ad_name: `Distinto · ${item.nombre.slice(0, 150)} · ${job.id}`,
      creative: JSON.stringify(
        newCreative(
          creative,
          job.video_id,
          video.picture,
          rev?.message || item.copy,
          rev?.title || item.nombre,
          rev?.cta || null,
        ),
      ),
    });
    await update(job, {
      ad_id: r.ad_id,
      state: "created",
      detail: "Anuncio creado; verificando su publicación.",
    });
    return;
  }
  if (["created", "publishing"].includes(job.state)) {
    await writeOnce(plan, job, "activate", "ads_activate_entity", {
      entity_id: job.ad_id,
      entity_type: "ad",
      object_ids: [job.ad_id],
      publish_as_active: true,
    });
    await update(job, {
      state: "publishing",
      detail: "Esperando confirmación de Meta y revisión del anuncio.",
    });
    let a: Row;
    try {
      a = await verifyAd(plan, job.ad_id, ctx.test.id);
    } catch (e) {
      if (e instanceof StrategyError && e.status === 502) return;
      throw e;
    }
    if (["DISAPPROVED", "WITH_ISSUES"].includes(a.effective_status))
      throw new StrategyError(
        "Meta requiere revisar este anuncio antes de entregarlo.",
        409,
      );
    if (
      a.status === "ACTIVE" &&
      ["ACTIVE", "PENDING_REVIEW", "IN_PROCESS"].includes(a.effective_status)
    ) {
      await update(job, {
        state: "testing",
        last_action_at: new Date().toISOString(),
        creative_id: a.creative.id,
        detail:
          a.effective_status === "ACTIVE"
            ? "Publicado en prueba."
            : "Publicado; pendiente de revisión de Meta.",
      });
      await strategyDB().query(
        "UPDATE ads_content_state SET ad_id=$1,account_id=$2,stage='prueba',updated_at=now() WHERE publicacion_id=$3 AND fingerprint=$4",
        [job.ad_id, plan.account_id, job.publicacion_id, job.fingerprint],
      );
      const rev = (job.revision as Revision | null) || null;
      await avisar(
        plan,
        `${job.id}:publicado`,
        `✅ Nuevo anuncio prendido en la campaña de testing: «${item.nombre}».` +
          (rev
            ? `\nTítulo: ${rev.title}\nBotón: ${rev.cta}\n\n${rev.message}${rev.notas ? `\n\nNota del agente: ${rev.notas}` : ""}`
            : ""),
        job.ad_id,
      );
    }
  }
}
export function runAutomation(
  brandId: string,
  api: Partial<AutomationProvider> = realProvider,
) {
  return providers.run(api, () => run(brandId));
}
async function run(brandId: string) {
  const db = strategyDB(),
    c = await db.connect();
  try {
    const l = await c.query("SELECT pg_try_advisory_lock(hashtext($1)) ok", [
      `ads-execution:${brandId}`,
    ]);
    if (!l.rows[0].ok)
      throw new StrategyError("Ya hay una revisión en curso.", 409);
    const plan = (
      await c.query<Plan>(
        "SELECT * FROM ads_automation_plans WHERE marca_id=$1",
        [brandId],
      )
    ).rows[0];
    if (!plan?.enabled)
      throw new StrategyError(
        "Activa primero la automatización de esta marca.",
        409,
      );
    await authorized(plan);
    if (!(await provider().executionPermission())) {
      const result = {
        error:
          "Falta autorizar ads_management en Meta para crear, activar y pausar anuncios. La lectura de métricas sigue disponible.",
      };
      await c.query(
        "UPDATE ads_automation_plans SET last_run_at=now(),last_result=$2 WHERE id=$1",
        [plan.id, result],
      );
      await avisar(
        plan,
        "permiso:ads_management",
        "⚠️ No puedo subir videos a Ads: falta autorizar la administración de anuncios en Meta (Ads → Automatización).",
      );
      return result;
    }
    const { context, creative } = await provider().validateAutomation(
      brandId,
      automationSchema.parse(plan.config),
    );
    if (context.signature !== plan.context.signature)
      throw new StrategyError(
        "Cambió la campaña, el destino o el anuncio de referencia. Revisa el flujo antes de continuar.",
        409,
      );
    const jobs = (
      await c.query(
        "SELECT * FROM ads_automation_jobs WHERE plan_id=$1 ORDER BY created_at",
        [plan.id],
      )
    ).rows;
    const room =
      plan.config.maxTests -
      jobs.filter((j) => !["paused", "kept", "promoted"].includes(j.state))
        .length;
    if (room > 0) {
      await c.query(
        `INSERT INTO ads_automation_jobs(plan_id,publicacion_id,fingerprint,plan_revision) SELECT $1,p.id,s.fingerprint,$2 FROM publicaciones p JOIN ads_content_state s ON s.publicacion_id=p.id JOIN ads_automation_plans a ON a.id=$1 AND a.marca_id=p.marca_id WHERE p.marca_id=$3 AND s.ad_id IS NULL AND ${ELEGIBLE_SQL} AND ($4 OR (s.target_campaign_id=$5 AND s.selected_fingerprint=s.fingerprint)) AND NOT EXISTS(SELECT 1 FROM ads_automation_jobs j WHERE j.publicacion_id=p.id AND j.fingerprint=s.fingerprint) ORDER BY p.created_at LIMIT $6 ON CONFLICT DO NOTHING`,
        [
          plan.id,
          plan.revision,
          brandId,
          plan.config.autoQueue,
          context.test.campaignId,
          room,
        ],
      );
    }
    const pending = (
      await c.query(
        "SELECT * FROM ads_automation_jobs WHERE plan_id=$1 AND state IN ('queued','processing','created','publishing') ORDER BY created_at LIMIT 1",
        [plan.id],
      )
    ).rows[0];
    if (pending) {
      try {
        await advance(plan, pending, creative);
      } catch (e) {
        const detail = e instanceof Error ? e.message : "Revisión necesaria.";
        await update(pending, { state: "blocked", detail });
        const nombre = (
          await c.query("SELECT nombre FROM publicaciones WHERE id=$1", [
            pending.publicacion_id,
          ])
        ).rows[0]?.nombre;
        await avisar(
          plan,
          `${pending.id}:bloqueado`,
          `⚠️ No pude subir «${nombre || "un video"}» a la campaña de testing: ${detail}`,
          pending.ad_id,
        );
      }
    }
    const reading = await provider().liveSamples(context),
      decisions = relativeDecisions(
        reading.samples,
        plan.config.minDays,
        plan.config.minResults,
      );
    const managed = (
      await c.query(
        "SELECT * FROM ads_automation_jobs WHERE plan_id=$1 AND state IN ('testing','kept','promoting') ORDER BY created_at",
        [plan.id],
      )
    ).rows;
    const recent = (
      await c.query(
        "SELECT 1 FROM ads_automation_operations o JOIN ads_automation_jobs j ON j.id=o.job_id WHERE j.plan_id=$1 AND o.kind IN ('pause','promote') AND o.created_at>now()-($2*interval '1 hour') LIMIT 1",
        [plan.id, plan.config.cooldownHours],
      )
    ).rowCount;
    let changed = !!recent;
    for (const job of managed) {
      if (
        (changed && job.state !== "promoting") ||
        (job.last_action_at &&
          Date.now() - Date.parse(job.last_action_at) <
            plan.config.cooldownHours * 3600000)
      )
        continue;
      const d = decisions.find((d) => d.id === job.ad_id);
      try {
        if (d?.action === "pause" && job.state !== "promoting") {
          await verifyAd(plan, job.ad_id, context.test.id);
          const r = await writeOnce(plan, job, "pause", "ads_update_entity", {
            entity_id: job.ad_id,
            entity_type: "ad",
            fields: JSON.stringify({ status: "PAUSED" }),
          });
          if (r.is_draft === true)
            await writeOnce(plan, job, "commit_pause", "ads_activate_entity", {
              entity_id: job.ad_id,
              entity_type: "ad",
              object_ids: [job.ad_id],
              publish_as_active: false,
            });
          const after = await verifyAd(plan, job.ad_id, context.test.id);
          if (after.status !== "PAUSED")
            throw new StrategyError(
              "La pausa aún no está confirmada por Meta.",
              409,
            );
          await update(job, {
            state: "paused",
            detail: d.reason,
            last_action_at: new Date().toISOString(),
          });
          await c.query(
            "UPDATE ads_content_state SET stage='pausado' WHERE publicacion_id=$1 AND ad_id=$2",
            [job.publicacion_id, job.ad_id],
          );
          await avisar(plan, `${job.id}:pausado`, `⏸️ Pausé un anuncio del testing: ${d.reason}`, job.ad_id);
          changed = true;
        } else if (
          (d?.action === "keep" || job.state === "promoting") &&
          plan.config.strategy === "test_campaign" &&
          job.state !== "kept"
        ) {
          const source = await verifyAd(plan, job.ad_id, context.test.id);
          if (!job.promoted_ad_id) {
            const r = await writeOnce(plan, job, "promote", "ads_create_ad", {
              ad_set_id: context.main.id,
              ad_name: `Distinto · Validado · ${job.id}`,
              creative: JSON.stringify({ creative_id: source.creative.id }),
            });
            await update(job, {
              promoted_ad_id: r.ad_id,
              state: "promoting",
              detail: "Incorporando el creativo a la campaña principal.",
            });
          }
          await writeOnce(
            plan,
            job,
            "activate_promoted",
            "ads_activate_entity",
            {
              entity_id: job.promoted_ad_id,
              entity_type: "ad",
              object_ids: [job.promoted_ad_id],
              publish_as_active: true,
            },
          );
          const main = await verifyAd(
            plan,
            job.promoted_ad_id,
            context.main.id,
          );
          if (main.effective_status === "ACTIVE") {
            // Only retire the test after the promoted copy is actually delivering.
            const r = await writeOnce(
              plan,
              job,
              "retire_test",
              "ads_update_entity",
              {
                entity_id: job.ad_id,
                entity_type: "ad",
                fields: JSON.stringify({ status: "PAUSED" }),
              },
            );
            if (r.is_draft === true)
              await writeOnce(
                plan,
                job,
                "commit_retire",
                "ads_activate_entity",
                {
                  entity_id: job.ad_id,
                  entity_type: "ad",
                  object_ids: [job.ad_id],
                  publish_as_active: false,
                },
              );
            const old = await verifyAd(plan, job.ad_id, context.test.id);
            if (old.status !== "PAUSED")
              throw new StrategyError(
                "La copia principal está activa; falta confirmar la pausa de la prueba.",
                409,
              );
            await update(job, {
              state: "promoted",
              last_action_at: new Date().toISOString(),
              detail:
                "Activo en principal; prueba pausada. Se conservó el creativo y su historial.",
            });
            await c.query(
              "UPDATE ads_content_state SET ad_id=$1,stage='ganador' WHERE publicacion_id=$2 AND ad_id=$3",
              [job.promoted_ad_id, job.publicacion_id, job.ad_id],
            );
            await avisar(
              plan,
              `${job.id}:promovido`,
              "🏆 Un anuncio ganó el testing y ya está activo en la campaña principal; pausé su versión de prueba.",
              job.promoted_ad_id,
            );
          }
          changed = true;
        } else if (d?.action === "keep" && job.state === "testing") {
          await update(job, {
            state: "kept",
            detail: d.reason,
            last_action_at: new Date().toISOString(),
          });
          await c.query(
            "UPDATE ads_content_state SET stage='ganador' WHERE publicacion_id=$1 AND ad_id=$2",
            [job.publicacion_id, job.ad_id],
          );
        }
      } catch (e) {
        await update(job, {
          state: "blocked",
          detail: e instanceof Error ? e.message : "Revisión necesaria.",
        });
        changed = true;
      }
    }
    // Vigilancia del agente de Ads: reglas de aviso sobre cada anuncio en prueba (solo avisan).
    try {
      const vigilados = (
        await c.query(
          "SELECT j.ad_id,p.nombre FROM ads_automation_jobs j JOIN publicaciones p ON p.id=j.publicacion_id WHERE j.plan_id=$1 AND j.state IN ('testing','kept') AND j.ad_id IS NOT NULL",
          [plan.id],
        )
      ).rows;
      if (vigilados.length) {
        const ref =
          plan.config.costoObjetivo ?? costoReferencia(reading.samples);
        const lecturas = await provider().alertReadings(
          context,
          vigilados.map((v) => v.ad_id),
        );
        for (const l of lecturas) {
          const nombre = vigilados.find((v) => v.ad_id === l.id)?.nombre;
          for (const av of avisosAnuncio(l, ref, context.currency))
            await avisar(
              plan,
              `${l.id}:${av.regla}`,
              `${av.grave ? "⚠️" : "📈"} «${nombre || l.id}»: ${av.texto}`,
              l.id,
            );
        }
      }
    } catch (e) {
      console.error("ads vigilancia", e instanceof Error ? e.message : e);
    }
    const result = {
      at: new Date().toISOString(),
      range: reading.range,
      decisions,
      budget: "Presupuesto de Meta conservado",
      queue: pending
        ? "Procesando contenido"
        : "Esperando videos con objetivo Video Ads en el estado elegido",
    };
    await c.query(
      "UPDATE ads_automation_plans SET last_run_at=now(),last_result=$2 WHERE id=$1",
      [plan.id, result],
    );
    return result;
  } finally {
    await c
      .query("SELECT pg_advisory_unlock(hashtext($1))", [
        `ads-execution:${brandId}`,
      ])
      .catch(() => {});
    c.release();
  }
}
