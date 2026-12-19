"use client";
import { useEffect, useState } from "react";
import { Play, Pause, RefreshCw, Workflow } from "lucide-react";
import {
  automationSchema,
  TRIGGER_LABEL,
  type AutomationConfig,
} from "@/lib/ads/automation-model";
import type { automationState } from "@/lib/ads/automation";
import type { AdsetOption } from "@/lib/ads/automation-meta";
import type { Workspace } from "@/lib/ads/server";
import "./automation.css";
type State = Awaited<ReturnType<typeof automationState>> & {
  optionsError?: string;
  executionPermission?: boolean;
  canAuthorizeMeta?: boolean;
  options?: {
    adsets: AdsetOption[];
    templates: { id: string; name: string; adsetId: string }[];
  };
};
const labels: Record<string, string> = {
  queued: "En cola",
  processing: "Procesando video",
  created: "Creado",
  publishing: "Revisión de Meta",
  testing: "En prueba",
  kept: "Conservar",
  paused: "Pausado",
  promoting: "Pasando a principal",
  promoted: "Activo en principal",
  blocked: "Revisar",
};
export function AutomationControl({ w }: { w: Workspace }) {
  const [data, setData] = useState<State | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [reload, setReload] = useState(0);
  useEffect(() => {
    let cancelled = false;
    fetch(
      `/api/ads/automation?marca=${encodeURIComponent(w.brand.slug)}&options=1`,
    )
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        if (!cancelled) {
          setData(d);
          setError("");
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [w.brand.slug, reload]);
  useEffect(() => {
    let cancelled = false;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      fetch(`/api/ads/automation?marca=${encodeURIComponent(w.brand.slug)}`)
        .then(async (r) => {
          if (!r.ok) return;
          const next = await r.json();
          if (!cancelled) setData((old) => (old ? { ...old, ...next } : old));
        })
        .catch(() => {});
    }, 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [w.brand.slug]);
  async function action(payload: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/ads/automation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, marca: w.brand.slug }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      setData((old) => ({ ...old, ...d, options: old?.options }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo completar.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="ads-auto ads-panel">
      <header>
        <div>
          <h2>
            <Workflow size={21} /> Automatización
          </h2>
          <p>Pruebas constantes, con el presupuesto actual de Meta.</p>
        </div>
        <span className="ads-badge">
          {data?.plan?.enabled
            ? data.executionPermission
              ? "Activa"
              : "Falta autorización Meta"
            : "Detenida"}
        </span>
        <button
          aria-label="Actualizar automatización"
          disabled={busy}
          onClick={() => setReload((x) => x + 1)}
        >
          <RefreshCw size={17} />
        </button>
      </header>
      {error && (
        <p role="alert" className="ads-auto-error">
          {error}
        </p>
      )}
      {!data && !error && <p>Cargando flujo…</p>}
      {data && (
        <>
          {data.optionsError && <p role="alert">{data.optionsError}</p>}
          {!data.executionPermission && (
            <div className="ads-auto-flow">
              <p>
                Meta permite consultar tus campañas. Para que este flujo
                publique y pause anuncios, autoriza también su administración.
              </p>
              {data.canAuthorizeMeta ? (
                <form method="post" action="/api/meta/ads-mcp/start">
                  <input type="hidden" name="enable_ads_management" value="1" />
                  <button className="ads-primary" type="submit">
                    Autorizar ejecución en Meta
                  </button>
                </form>
              ) : (
                <p>Pedro puede autorizarlo desde su usuario.</p>
              )}
            </div>
          )}
          <AutomationForm
            key={`${data.plan?.revision || 0}:${w.brand.id}`}
            data={data}
            disabled={busy || !w.canManage}
            onSave={(config, enabled) =>
              action({
                action: "save",
                config,
                enabled,
                revision: data.plan?.revision || 0,
              })
            }
          />
          {data.plan && (
            <div className="ads-auto-actions">
              <button
                disabled={busy || !w.canManage || !data.plan.enabled}
                onClick={() => action({ action: "run" })}
              >
                <RefreshCw size={16} />
                {busy ? "Revisando…" : "Revisar ahora"}
              </button>
              {data.plan.enabled && (
                <button
                  disabled={busy || !w.canManage}
                  onClick={() => action({ action: "stop" })}
                >
                  <Pause size={16} />
                  Detener automatización
                </button>
              )}
              <small>
                Detener el motor conserva los anuncios publicados. Puedes
                pausarlos en Meta.
              </small>
            </div>
          )}
          {data.plan?.config.soloNuevos !== false &&
            data.plan?.config.desde && (
              <p>
                Cuentan los videos desde el{" "}
                {new Date(data.plan.config.desde).toLocaleString("es-PE", {
                  timeZone: "America/Lima",
                })}
                .
              </p>
            )}
          <div className="ads-auto-flow">
            Video con objetivo «Video Ads» en estado{" "}
            {TRIGGER_LABEL[data.plan?.config.trigger || "aprobado"]} → Agente
            revisa copy y botón → Prendido en la campaña de testing → Avisos por
            WhatsApp
          </div>
          {data.plan?.last_run_at && (
            <p>
              Última revisión:{" "}
              {new Date(data.plan.last_run_at).toLocaleString("es-PE", {
                timeZone: "America/Lima",
              })}
              . {data.plan.last_result?.error || data.plan.last_result?.queue}
            </p>
          )}
          <div className="ads-auto-jobs">
            {data.jobs.map((j) => (
              <article key={j.id}>
                <div>
                  <b>{j.nombre}</b>
                  <small>{j.detail}</small>
                </div>
                <span>{labels[j.state] || j.state}</span>
                {(j.promoted_ad_id || j.ad_id) && (
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={`https://adsmanager.facebook.com/adsmanager/manage/ads?act=${data.plan?.account_id}&selected_ad_ids=${j.promoted_ad_id || j.ad_id}`}
                  >
                    Ver en Meta ↗
                  </a>
                )}
              </article>
            ))}
            {!data.jobs.length && (
              <p>
                Los videos aparecerán aquí cuando tengan objetivo «Video Ads» y
                lleguen al estado elegido. Los anuncios existentes siguen
                funcionando en Meta.
              </p>
            )}
          </div>
          {!!data.plan?.last_result?.decisions?.length && (
            <details>
              <summary>Cómo se evalúan los anuncios</summary>
              {data.plan.last_result.decisions.map(
                (d: { id: string; reason: string }) => (
                  <p key={d.id}>
                    <b>
                      {w.snapshot?.ads.find((a) => a.id === d.id)?.name || d.id}
                    </b>{" "}
                    · {d.reason}
                  </p>
                ),
              )}
              <small>
                Los anuncios anteriores se usan como referencia; el motor solo
                modifica los que publica este flujo.
              </small>
            </details>
          )}
        </>
      )}
    </section>
  );
}
function AutomationForm({
  data,
  disabled,
  onSave,
}: {
  data: State;
  disabled: boolean;
  onSave: (c: AutomationConfig, e: boolean) => void;
}) {
  const [strategy, setStrategy] = useState<AutomationConfig["strategy"]>(
    data.plan?.config.strategy || "same_adset",
  );
  const [main, setMain] = useState(data.plan?.config.mainAdsetId || ""),
    [test, setTest] = useState(data.plan?.config.testAdsetId || ""),
    [template, setTemplate] = useState(data.plan?.config.templateAdId || "");
  const [auto, setAuto] = useState(data.plan?.config.autoQueue ?? true),
    [max, setMax] = useState(data.plan?.config.maxTests || 2),
    [trigger, setTrigger] = useState<AutomationConfig["trigger"]>(
      data.plan?.config.trigger || "aprobado",
    ),
    [revisar, setRevisar] = useState(data.plan?.config.revisarCopy ?? true),
    [soloNuevos, setSoloNuevos] = useState(
      data.plan?.config.soloNuevos ?? true,
    ),
    [aviso, setAviso] = useState(data.plan?.config.avisoWhatsapp || ""),
    [costo, setCosto] = useState(
      data.plan?.config.costoObjetivo ? String(data.plan.config.costoObjetivo) : "",
    );
  const opts = data.options,
    selected = opts?.adsets.find((s) => s.id === main);
  const config = automationSchema.safeParse({
    ...data.plan?.config,
    strategy,
    mainAdsetId: main,
    testAdsetId: strategy === "test_campaign" ? test : null,
    templateAdId: template,
    autoQueue: auto,
    maxTests: max,
    trigger,
    revisarCopy: revisar,
    soloNuevos,
    avisoWhatsapp: aviso.trim() || null,
    costoObjetivo: costo.trim() ? Number(costo) : null,
  });
  return (
    <>
      <div className="ads-auto-modes">
        {(
          [
            [
              "same_adset",
              "Dentro de la campaña",
              "Prueba anuncios en un conjunto. Los que funcionan se quedan.",
            ],
            [
              "test_campaign",
              "Campaña de testing → principal",
              "Los videos nuevos entran prendidos a la campaña de testing; el que gana pasa a la principal.",
            ],
          ] as const
        ).map(([v, title, desc]) => (
          <button
            key={v}
            disabled={disabled}
            aria-pressed={strategy === v}
            onClick={() => setStrategy(v)}
          >
            <b>{title}</b>
            <small>{desc}</small>
          </button>
        ))}
      </div>
      <div className="ads-auto-fields">
        <label>
          Conjunto de la campaña principal
          <select
            disabled={disabled}
            value={main}
            onChange={(e) => {
              setMain(e.target.value);
              setTemplate("");
              setTest("");
            }}
          >
            <option value="">Elegir campaña y conjunto</option>
            {opts?.adsets.map((s) => (
              <option key={s.id} value={s.id}>
                {s.campaign} · {s.name}
              </option>
            ))}
          </select>
        </label>
        {strategy === "test_campaign" && (
          <label>
            Conjunto de la campaña de testing
            <select
              disabled={disabled}
              value={test}
              onChange={(e) => setTest(e.target.value)}
            >
              <option value="">Elegir otra campaña</option>
              {opts?.adsets
                .filter(
                  (s) =>
                    s.campaignId !== selected?.campaignId &&
                    s.objective === selected?.objective,
                )
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.campaign} · {s.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label>
          Anuncio de referencia para identidad y destino
          <select
            disabled={disabled || !main}
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
          >
            <option value="">Elegir un video activo</option>
            {opts?.templates
              .filter((t) => t.adsetId === main)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </select>
        </label>
      </div>
      {selected && (
        <p>
          {selected.goal === "CONVERSATIONS"
            ? "Evaluación por conversaciones"
            : selected.goal === "OFFSITE_CONVERSIONS"
              ? "Evaluación por compras atribuidas por Meta"
              : "Evaluación por leads"}{" "}
          · {selected.budget}. Conserva identidad, destino y llamada a la acción
          del anuncio de referencia.
        </p>
      )}
      <div className="ads-auto-fields">
        <label>
          Sube el video a Ads cuando esté
          <select
            disabled={disabled}
            value={trigger}
            onChange={(e) =>
              setTrigger(e.target.value as AutomationConfig["trigger"])
            }
          >
            <option value="editado">Editado</option>
            <option value="aprobado">Aprobado (recomendado)</option>
            <option value="publicado">Publicado</option>
          </select>
        </label>
        <label>
          Avisar por WhatsApp a
          <input
            disabled={disabled}
            value={aviso}
            placeholder="51999888777 o ID del grupo …@g.us"
            onChange={(e) => setAviso(e.target.value)}
          />
        </label>
        <label>
          Costo por resultado objetivo (opcional)
          <input
            disabled={disabled}
            inputMode="decimal"
            value={costo}
            placeholder="Si lo dejas vacío, usa el promedio del conjunto"
            onChange={(e) => setCosto(e.target.value.replace(/[^\d.]/g, ""))}
          />
        </label>
      </div>
      <div className="ads-auto-options">
        <label>
          <input
            type="checkbox"
            disabled={disabled}
            checked={revisar}
            onChange={(e) => setRevisar(e.target.checked)}
          />{" "}
          El agente de Ads revisa copy, título y botón antes de publicar
        </label>
        <label>
          <input
            type="checkbox"
            disabled={disabled}
            checked={soloNuevos}
            onChange={(e) => setSoloNuevos(e.target.checked)}
          />{" "}
          Solo videos que lleguen al estado desde que se activa (los anteriores
          no entran)
        </label>
        <label>
          <input
            type="checkbox"
            disabled={disabled}
            checked={auto}
            onChange={(e) => setAuto(e.target.checked)}
          />{" "}
          Incorporar automáticamente los videos «Video Ads»
        </label>
        <label>
          Nuevos a la vez{" "}
          <select
            disabled={disabled}
            value={max}
            onChange={(e) => setMax(Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      {!auto && (
        <p>
          Usa la selección manual de abajo para preparar videos de la campaña de
          destino.
        </p>
      )}
      {!config.success && (aviso.trim() || costo.trim()) && (
        <p role="alert">
          Revisa el WhatsApp (solo números con código de país, o un grupo
          …@g.us) y el costo objetivo.
        </p>
      )}
      <p>
        Compara resultados dentro del mismo conjunto.
        Espera al menos 7 días y la atribución; una prueba con poco gasto sigue
        en observación. Publica y pausa solo anuncios de este flujo. No aumenta
        presupuestos. Pasar un creativo a otra campaña crea un anuncio nuevo; no
        transfiere su aprendizaje.
      </p>
      <div className="ads-auto-actions">
        <button
          disabled={disabled || !config.success}
          onClick={() => config.success && onSave(config.data, false)}
        >
          Guardar detenido
        </button>
        <button
          className="ads-primary"
          disabled={disabled || !config.success}
          onClick={() => config.success && onSave(config.data, true)}
        >
          <Play size={16} />
          {data.plan?.enabled ? "Guardar flujo activo" : "Activar este flujo"}
        </button>
      </div>
    </>
  );
}
