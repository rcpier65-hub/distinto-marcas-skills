"use client";
/* eslint-disable @next/next/no-img-element -- Original Meta thumbnails. */
import { useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  ChartLine,
  GitCompareArrows,
  Video,
  Play,
  Check,
  Search,
  PauseCircle,
  RefreshCw,
} from "lucide-react";
import {
  campaigns,
  campaignOutcome,
  outcomeLabels,
  dates,
  performance,
  commerceTotals,
} from "@/lib/ads/analysis";
import {
  ready,
  type Snapshot,
  type Metrics,
  type Campaign,
  type Settings,
} from "@/lib/ads/model";
import type { Workspace } from "@/lib/ads/server";
import {
  deliveryLabel,
  learningLabel,
  pausedAd,
} from "@/lib/ads/delivery-model";
const num = (n: number | null | undefined) =>
  n == null
    ? "—"
    : new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 }).format(n);
const money = (n: number | null | undefined, c: string) =>
  n == null
    ? "—"
    : new Intl.NumberFormat("es-PE", {
        style: "currency",
        currency: c || "PEN",
      }).format(n);
const day = (d: string) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("es-PE", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
type ChartMetric =
  | "conversations"
  | "purchases"
  | "spend"
  | "leads"
  | "clicks"
  | "shopifyOrders"
  | "shopifyRevenue";
const metricNames: Record<ChartMetric, string> = {
  conversations: "Mensajes de anuncios",
  purchases: "Compras · Meta",
  spend: "Inversión · Meta",
  leads: "Leads · Meta",
  clicks: "Clics · Meta",
  shopifyOrders: "Compras identificadas · Shopify",
  shopifyRevenue: "Cobrado neto · Shopify",
};
export function CampaignChart({
  snapshot: s,
  campaign,
}: {
  snapshot: Snapshot | null | undefined;
  campaign?: Campaign;
}) {
  const defaultMetric: ChartMetric =
    campaignOutcome(campaign) === "compras"
      ? "purchases"
      : campaignOutcome(campaign) === "leads"
        ? "leads"
        : campaignOutcome(campaign) === "clics"
          ? "clicks"
          : "conversations";
  const [metric, setMetric] = useState<ChartMetric>(defaultMetric),
    [mode, setMode] = useState("bars"),
    [selected, setSelected] = useState<number | null>(null);
  if (!s)
    return (
      <div className="ads-chart-empty">
        Consulta Meta para ver la evolución diaria.
      </div>
    );
  if (campaign && !s.schemaVersion)
    return (
      <div className="ads-chart-empty">
        Consulta Meta para cargar el desglose de esta campaña.
      </div>
    );
  const commerce = metric.startsWith("shopify"),
    monetary = metric === "spend" || metric === "shopifyRevenue",
    currency = commerce ? s.commerce?.totals.currency || "PEN" : s.currency;
  const format = (n: number | null | undefined) =>
    monetary ? money(n, currency) : num(n);
  const currentDays = dates(s.range),
    previousDays = s.comparison ? dates(s.comparison.range) : [];
  const value = (date: string | undefined, prior: boolean): number | null => {
    if (!date) return null;
    if (commerce) {
      const c = prior ? s.comparison?.commerce : s.commerce;
      if (c?.state !== "ready") return null;
      return c.daily
        .filter(
          (x) => x.date === date && (!campaign || x.campaignId === campaign.id),
        )
        .reduce(
          (sum, x) => sum + (metric === "shopifyOrders" ? x.orders : x.revenue),
          0,
        );
    }
    const rows = prior ? s.comparison?.daily : s.daily;
    if (!rows) return null;
    const row = rows.find((d) => d.date === date);
    return row ? (row[metric as keyof Metrics] ?? null) : 0;
  };
  const points = currentDays.map((date, i) => ({
    date,
    previousDate: previousDays[i],
    n: value(date, false),
    prev: value(previousDays[i], true),
  }));
  const max = Math.max(
    1,
    ...points.flatMap((p) => [p.n || 0, mode === "compare" ? p.prev || 0 : 0]),
  );
  const pick =
    points[Math.min(selected ?? points.length - 1, points.length - 1)];
  const x = (i: number) => ((i + 0.5) / points.length) * 1000,
    y = (n: number) => 150 - (n / max) * 136;
  const path = (key: "n" | "prev") => {
    let move = true;
    return points
      .map((p, i) => {
        if (p[key] == null) {
          move = true;
          return "";
        }
        const cmd = `${move ? "M" : "L"}${x(i)},${y(p[key]!)}`;
        move = false;
        return cmd;
      })
      .join(" ");
  };
  const currentTotal = commerce
    ? commerceTotals(s.commerce, campaign?.id || "")?.[
        metric === "shopifyOrders" ? "orders" : "revenue"
      ]
    : s.totals[metric as keyof Metrics];
  const priorTotal = commerce
    ? commerceTotals(s.comparison?.commerce, campaign?.id || "")?.[
        metric === "shopifyOrders" ? "orders" : "revenue"
      ]
    : s.comparison?.totals[metric as keyof Metrics];
  const delta =
    currentTotal != null && priorTotal != null && priorTotal > 0
      ? ((currentTotal - priorTotal) / priorTotal) * 100
      : null;
  return (
    <div className="ads-chart-interactive">
      <div className="ads-chart-options">
        <select
          aria-label="Métrica del gráfico"
          value={metric}
          onChange={(e) => setMetric(e.target.value as ChartMetric)}
        >
          {Object.entries(metricNames)
            .filter(([k]) => !k.startsWith("shopify") || !!s.commerce)
            .map(([k, n]) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
        </select>
        <div className="ads-chart-modes" aria-label="Tipo de gráfico">
          {[
            ["bars", "Barras", BarChart3],
            ["lines", "Líneas", ChartLine],
            ["compare", "Mes anterior", GitCompareArrows],
          ].map(([id, label, Icon]) => (
            <button
              key={id as string}
              aria-label={label as string}
              aria-pressed={mode === id}
              onClick={() => setMode(id as string)}
            >
              {typeof Icon !== "string" && <Icon size={15} />}
              <span>{label as string}</span>
            </button>
          ))}
        </div>
      </div>
      {mode === "compare" && (
        <div className="ads-comparison-note">
          {s.comparison ? (
            <>
              Mismo tramo del mes anterior: {day(s.comparison.range.since)}–
              {day(s.comparison.range.until)} · {format(priorTotal)}{" "}
              {delta != null && (
                <b>
                  {delta > 0 ? "+" : ""}
                  {delta.toFixed(1)}%
                </b>
              )}
            </>
          ) : (
            s.comparisonError || "Consulta Meta para cargar el mes anterior."
          )}
        </div>
      )}
      <div className="ads-chart-readout" role="status" aria-live="polite">
        <span>{pick ? day(pick.date) : ""}</span>
        <strong>{format(pick?.n)}</strong>
        <span>{metricNames[metric]}</span>
        {mode === "compare" && pick?.previousDate && (
          <span className="ads-prior-key">
            {day(pick.previousDate)}: <b>{format(pick.prev)}</b>
          </span>
        )}
      </div>
      <div className="ads-chart-canvas" aria-label={metricNames[metric]}>
        <span className="ads-chart-ceiling">{format(max)}</span>
        <svg
          viewBox="0 0 1000 160"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {[14, 82, 150].map((n) => (
            <line
              key={n}
              x1="0"
              x2="1000"
              y1={n}
              y2={n}
              stroke="var(--ads-line)"
              strokeDasharray="3 5"
            />
          ))}
          {mode === "bars" ? (
            points.map(
              (p, i) =>
                p.n != null && (
                  <rect
                    key={p.date}
                    x={x(i) - Math.min(22, 300 / points.length)}
                    y={y(p.n)}
                    width={Math.min(44, 600 / points.length)}
                    height={Math.max(2, 150 - y(p.n))}
                    rx="4"
                    fill={i === selected ? "#5b21b6" : "#9464ee"}
                  />
                ),
            )
          ) : (
            <>
              <path
                d={path("n")}
                fill="none"
                stroke="#8951e8"
                strokeWidth="3"
                vectorEffect="non-scaling-stroke"
              />
              {mode === "compare" && (
                <path
                  d={path("prev")}
                  fill="none"
                  stroke="#259fba"
                  strokeWidth="2"
                  strokeDasharray="6 4"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {points.map(
                (p, i) =>
                  p.n != null && (
                    <circle
                      key={p.date}
                      cx={x(i)}
                      cy={y(p.n)}
                      r="4"
                      fill="#8951e8"
                    />
                  ),
              )}
            </>
          )}
        </svg>
        <div className="ads-chart-hits">
          {points.map((p, i) => (
            <button
              key={p.date}
              className={selected === i ? "selected" : ""}
              aria-label={`${day(p.date)}: ${format(p.n)} ${metricNames[metric]}`}
              aria-pressed={selected === i}
              onMouseEnter={() => setSelected(i)}
              onFocus={() => setSelected(i)}
              onClick={() => setSelected(i)}
            >
              <span>
                {points.length <= 14 || i % Math.ceil(points.length / 10) === 0
                  ? p.date.slice(8)
                  : ""}
              </span>
            </button>
          ))}
        </div>
      </div>
      <details className="ads-chart-table">
        <summary>Ver cifras por día</summary>
        <div>
          {points.map((p) => (
            <p key={p.date}>
              <span>{day(p.date)}</span>
              <strong>
                {format(p.n)}
                {mode === "compare" ? ` / ${format(p.prev)}` : ""}
              </strong>
            </p>
          ))}
        </div>
      </details>
      {commerce && (
        <small className="ads-attribution-note">
          Última visita con UTM · fecha del pedido en Lima. Incluye solo compras
          identificadas, no todas las ventas.
        </small>
      )}
    </div>
  );
}
export function ActiveCreatives({
  w,
  snapshot: s,
  compact = true,
  deliveryBusy = false,
  deliveryError = "",
  onRefresh,
}: {
  w: Workspace;
  snapshot: Snapshot | null | undefined;
  compact?: boolean;
  deliveryBusy?: boolean;
  deliveryError?: string;
  onRefresh?: () => void;
}) {
  const cs = campaigns(w.snapshot);
  const ranked = (a: NonNullable<typeof s>["ads"][number]) => {
    const outcome = campaignOutcome(cs.find((c) => c.id === a.campaignId));
    return (
      a.metrics[
        outcome === "compras"
          ? "purchases"
          : outcome === "mensajes"
            ? "conversations"
            : outcome === "leads"
              ? "leads"
              : "clicks"
      ] || 0
    );
  };
  const ads = [...(s?.ads || [])].sort(
    (a, b) =>
      ranked(b) - ranked(a) ||
      Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE") ||
      (b.metrics.spend || 0) - (a.metrics.spend || 0),
  );
  return (
    <section
      className={`ads-panel ads-live-creatives ${compact ? "compact" : ""}`}
    >
      <div className="ads-section-head">
        <h2>Anuncios y resultados</h2>
        <span className="ads-badge">
          {ads.filter((a) => a.status === "ACTIVE").length} activos ·{" "}
          {ads.length} total
        </span>
        {onRefresh && (
          <button
            className="ads-delivery-refresh"
            onClick={onRefresh}
            disabled={deliveryBusy}
            aria-label="Actualizar estado de anuncios"
            title="Consultar estado actual en Meta"
          >
            <RefreshCw size={14} className={deliveryBusy ? "ads-spin" : ""} />
          </button>
        )}
      </div>
      {deliveryError && (
        <p className="ads-delivery-warning" role="status">
          {deliveryError} Se conserva la última lectura.
        </p>
      )}
      <div className="ads-live-list">
        {ads.length ? (
          ads.map((a) => {
            const c = cs.find((c) => c.id === a.campaignId),
              p = performance(a, c, w.settings, s!.at, s!.range, w.loadedAt),
              shop =
                s?.commerce?.state === "ready"
                  ? s.commerce.ads[a.id]
                  : undefined,
              content = w.contents.find((v) => v.adId === a.id);
            return (
              <article
                className="ads-live-item"
                key={a.id}
                data-paused={pausedAd(a)}
                data-ad-id={a.id}
              >
                <a
                  className="ads-live-thumb"
                  href={
                    content?.url ||
                    `https://adsmanager.facebook.com/adsmanager/manage/ads?act=${s!.accountId}&selected_ad_ids=${a.id}`
                  }
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Ver ${a.name}`}
                >
                  {a.image ? (
                    <img src={a.image} alt="" loading="lazy" />
                  ) : (
                    <Video size={20} />
                  )}
                  <span>
                    {a.videoId || content ? (
                      <Play size={13} />
                    ) : (
                      <ArrowUpRight size={13} />
                    )}
                  </span>
                </a>
                <div className="ads-live-info">
                  <strong title={a.name}>{a.name}</strong>
                  <small>
                    {a.videoId || content ? "Video" : "Creativo"} ·{" "}
                    {deliveryLabel(a)}
                  </small>
                  <div className="ads-delivery-tags">
                    <span
                      data-learning={a.learningStatus || "UNKNOWN"}
                      title={`Estado de aprendizaje del conjunto: ${a.adset}`}
                    >
                      {learningLabel(a.learningStatus)}
                      {a.learningStatus ? " · conjunto" : ""}
                    </span>
                  </div>
                  <small>
                    {money(p.cost, s!.currency)} /{" "}
                    {p.outcome === "compras"
                      ? "compra"
                      : p.outcome === "mensajes"
                        ? "mensaje"
                        : p.outcome === "leads"
                          ? "lead"
                          : "clic"}
                  </small>
                  {w.settings.campaignTargets[a.campaignId]?.targetCost && (
                    <span
                      className="ads-quality"
                      data-tone={p.tone}
                      title={p.reason}
                    >
                      {p.label}
                    </span>
                  )}
                </div>
                <div
                  className="ads-live-result"
                  aria-label={`${num(p.result)} ${outcomeLabels[p.outcome]} atribuidos por Meta`}
                >
                  <strong>{num(p.result)}</strong>
                  <span>{outcomeLabels[p.outcome]} · Meta</span>
                  {p.outcome !== "mensajes" && (
                    <small>{num(a.metrics.conversations)} mensajes</small>
                  )}
                  {s?.commerce?.state === "ready" &&
                    p.outcome === "compras" && (
                      <small className="ads-live-shopify">
                        <b>{shop?.orders || 0}</b> Shopify · UTM
                        {shop ? (
                          <>
                            <br />
                            {money(shop.revenue, shop.currency || "PEN")}
                          </>
                        ) : null}
                      </small>
                    )}
                </div>
              </article>
            );
          })
        ) : (
          <p className="ads-muted">
            {s
              ? "No hay anuncios en esta selección."
              : "Consulta Meta para ver los anuncios."}
          </p>
        )}
      </div>
      <small className="ads-attribution-note">
        Resultados del periodo, incluidos los apagados. Mayor resultado primero.
        {s?.deliveryAt && (
          <>
            {" "}
            Estados:{" "}
            {new Date(s.deliveryAt).toLocaleTimeString("es-PE", {
              timeZone: "America/Lima",
              hour: "2-digit",
              minute: "2-digit",
            })}{" "}
            · actualización cada minuto.
          </>
        )}
      </small>
    </section>
  );
}
export function ShopifyResults({
  snapshot: s,
  campaignId,
}: {
  snapshot: Snapshot | null | undefined;
  campaignId: string;
}) {
  if (!s?.commerce)
    return (
      <p className="ads-muted">
        Consulta Meta para cargar también la conexión existente de Shopify.
      </p>
    );
  const t = commerceTotals(s.commerce, campaignId);
  return (
    <div className="ads-shopify">
      <strong>Shopify · pedidos atribuidos por UTM</strong>
      {t ? (
        <>
          <div>
            <b>
              {num(t.orders)} <small>pedidos</small>
            </b>
            <b>
              {money(t.revenue, t.currency || "PEN")}{" "}
              <small>cobrado neto</small>
            </b>
            <b>
              {num(s.totals.roas)} <small>ROAS informado por Meta</small>
            </b>
          </div>
          <small>
            Última visita con IDs UTM de campaña/anuncio. Pedidos pagados, netos
            de reembolsos. No es el total de la tienda: no incluye ventas sin
            atribución.{" "}
            {t.currency !== s.currency
              ? `Shopify en ${t.currency}; inversión en ${s.currency}. No mezclamos monedas para calcular ROAS.`
              : "Las cifras pueden diferir de Meta por su modelo y demora de atribución."}
          </small>
        </>
      ) : (
        <p role="status">{s.commerce.error}</p>
      )}
    </div>
  );
}
export function TestWorkflow({
  w,
  snapshot: s,
  campaign,
  onAction,
  busy,
}: {
  w: Workspace;
  snapshot: Snapshot | null | undefined;
  campaign?: Campaign;
  onAction: (data: Record<string, unknown>) => Promise<boolean>;
  busy: boolean;
}) {
  const [search, setSearch] = useState(""),
    [selected, setSelected] = useState<string[]>(
      w.contents
        .filter(
          (c) =>
            c.targetCampaignId === campaign?.id &&
            c.selectedFingerprint === c.fingerprint &&
            ready(c),
        )
        .map((c) => c.id),
    );
  const [target, setTarget] = useState(
      w.settings.campaignTargets[campaign?.id || ""]?.targetCost?.toString() ||
        "",
    ),
    [role, setRole] = useState<"principal" | "pruebas">(
      w.settings.campaignTargets[campaign?.id || ""]?.role || "principal",
    );
  const eligible = w.contents.filter((c) =>
    c.nombre.toLowerCase().includes(search.toLowerCase()),
  );
  const validSelection = selected.filter((id) =>
    w.contents.some((c) => c.id === id && ready(c)),
  );
  const latest = w.activity.find(
    (a) =>
      a.action === "Simulación" &&
      (!campaign || a.detail.campaignId === campaign.id),
  );
  const saveTarget = () => {
    if (!campaign) return;
    const settings: Settings = {
      ...w.settings,
      campaignTargets: {
        ...w.settings.campaignTargets,
        [campaign.id]: { targetCost: target ? Number(target) : null, role },
      },
    };
    return onAction({ action: "settings", settings, revision: w.revision });
  };
  return (
    <>
      <section className="ads-panel ads-workflow">
        <div className="ads-section-head">
          <div>
            <h2>Tu ciclo de pruebas</h2>
            <p>
              {campaign
                ? campaign.name
                : "Elige una campaña para preparar su siguiente tanda."}
            </p>
          </div>
          <span className="ads-badge">
            <PauseCircle size={14} /> Preparación manual
          </span>
        </div>
        <ol className="ads-workflow-steps">
          <li data-done={!!s}>
            <RefreshCw size={18} />
            <b>1. Leer resultados</b>
            <small>{s ? "Lectura disponible" : "Pendiente de consultar"}</small>
          </li>
          <li data-done={validSelection.length > 0}>
            <Video size={18} />
            <b>2. Preparar videos</b>
            <small>
              {validSelection.length} seleccionados / {w.settings.maxTests} por
              tanda
            </small>
          </li>
          <li data-done={!!latest}>
            <Check size={18} />
            <b>3. Evaluar</b>
            <small>
              {latest ? "Última simulación registrada" : "Pendiente de simular"}
            </small>
          </li>
          <li>
            <PauseCircle size={18} />
            <b>4. Aplicar mejoras</b>
            <small>Configura el flujo en Automatización</small>
          </li>
        </ol>
        {campaign && (
          <form
            className="ads-campaign-plan"
            onSubmit={(e) => {
              e.preventDefault();
              void saveTarget();
            }}
          >
            <label>
              Función de esta campaña
              <select
                aria-label="Función de campaña"
                value={role}
                onChange={(e) => setRole(e.target.value as typeof role)}
              >
                <option value="principal">
                  Principal · sostener resultados
                </option>
                <option value="pruebas">Pruebas · explorar creativos</option>
              </select>
            </label>
            <label>
              Meta de costo por {outcomeLabels[campaignOutcome(campaign)]} (
              {s?.currency})
              <input
                aria-label="Meta de costo de campaña"
                type="number"
                min="0.01"
                max="1000000"
                step="0.01"
                value={target}
                placeholder="Por definir"
                onChange={(e) => setTarget(e.target.value)}
              />
            </label>
            <button disabled={busy || !w.canManage}>Guardar meta</button>
            <small>
              Organiza la evaluación dentro de Distinto. No cambia el objetivo
              ni el presupuesto en Meta.
            </small>
          </form>
        )}
      </section>
      <div className="ads-workflow-grid">
        <section className="ads-panel ads-file-picker">
          <div className="ads-section-head">
            <div>
              <h2>Videos disponibles para Ads</h2>
              <p>
                Solo objetivo Anuncio / Ads. Editados y aprobados para poder
                seleccionarlos.
              </p>
            </div>
            <span className="ads-badge">{w.contents.length}</span>
          </div>
          <label className="ads-file-search">
            <Search size={15} />
            <input
              aria-label="Buscar video Ads"
              placeholder="Buscar un video…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <div className="ads-files">
            {eligible.map((c) => {
              const ok = ready(c),
                a = w.snapshot?.ads.find((a) => a.id === c.adId),
                stale =
                  c.targetCampaignId && c.selectedFingerprint !== c.fingerprint;
              return (
                <label
                  key={c.id}
                  className="ads-file"
                  data-selected={selected.includes(c.id)}
                >
                  <input
                    aria-label={`Seleccionar ${c.nombre}`}
                    type="checkbox"
                    disabled={
                      !campaign ||
                      !ok ||
                      !w.canManage ||
                      busy ||
                      (!selected.includes(c.id) &&
                        validSelection.length >= w.settings.maxTests)
                    }
                    checked={selected.includes(c.id) && ok}
                    onChange={(e) =>
                      setSelected((old) =>
                        e.target.checked
                          ? [...old, c.id]
                          : old.filter((id) => id !== c.id),
                      )
                    }
                  />
                  {c.thumbnail ? (
                    <img src={c.thumbnail} alt="" loading="lazy" />
                  ) : (
                    <span className="ads-file-icon">
                      <Video size={20} />
                    </span>
                  )}
                  <span>
                    <b>{c.nombre}</b>
                    <small>
                      {c.adId
                        ? a
                          ? `Publicado · ${a.status === "ACTIVE" ? "Activo" : "No activo"}`
                          : "Publicación vinculada · estado por consultar"
                        : "Sin publicación vinculada"}{" "}
                      ·{" "}
                      {c.changed || stale
                        ? "Versión por revisar"
                        : ok
                          ? "Listo para probar"
                          : !c.edited
                            ? "Falta editar"
                            : "Falta aprobar"}
                    </small>
                  </span>
                  {c.url && (
                    <a
                      href={c.url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Abrir video ${c.nombre}`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Play size={16} />
                    </a>
                  )}
                </label>
              );
            })}
            {!eligible.length && (
              <p className="ads-muted">
                No hay videos con objetivo Ads que coincidan.
              </p>
            )}
          </div>
          <button
            className="ads-primary"
            disabled={!campaign || busy || !w.canManage}
            onClick={() =>
              onAction({
                action: "select",
                range: w.range,
                campaignId: campaign!.id,
                items: validSelection.map((id) => ({
                  id,
                  fingerprint: w.contents.find((c) => c.id === id)!.fingerprint,
                })),
              })
            }
          >
            Guardar tanda · {validSelection.length} videos
          </button>
          <small className="ads-attribution-note">
            Guarda una selección para revisar. Un video sin vínculo puede haber
            sido publicado manualmente; vincúlalo desde Contenidos para
            reconocerlo.
          </small>
        </section>
        <ActiveCreatives w={w} snapshot={s} />
      </div>
      <details className="ads-strategy-note">
        <summary>Cómo organizar las pruebas y los ganadores</summary>
        <p>
          Mantén una campaña principal por objetivo: ventas web y mensajes se
          evalúan por separado. Con presupuesto limitado, prueba pocos videos
          dentro de una estructura sencilla. Una campaña de pruebas separada
          tiene sentido si ambas pueden reunir resultados suficientes.
        </p>
        <p>
          Compara videos con condiciones similares y usa Experimentos de Meta
          para una prueba controlada. No declares un ganador solo por unos días
          baratos. Valida costo, compras o calidad del contacto y demora de
          atribución. Mover o duplicar un anuncio no transfiere su aprendizaje
          ni garantiza el mismo rendimiento.
        </p>
        <p>
          Cuando un creativo funcione, pruébalo en la principal, conserva un
          registro de origen y escala en pasos revisados dentro del tope.
          Cambios grandes pueden alterar la entrega; no hay un porcentaje
          universal seguro.
        </p>
        <a
          href="https://secure.facebook.com/business/ads/performance-marketing"
          target="_blank"
          rel="noreferrer"
        >
          Criterios de Meta: estructura sencilla, diversidad creativa y medición{" "}
          <ArrowUpRight size={14} />
        </a>
      </details>
    </>
  );
}
