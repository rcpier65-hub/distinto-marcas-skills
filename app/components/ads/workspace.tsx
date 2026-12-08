"use client";
/* eslint-disable @next/next/no-img-element -- Meta CDN thumbnails expire and require their original URLs. */
import {
  useEffect,
  useRef,
  useState,
  useCallback,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  RefreshCw,
  Plus,
  MessageSquare,
  Play,
  SlidersHorizontal,
  Video,
  Check,
  ChevronRight,
  X,
  Send,
  PauseCircle,
  Activity,
  TrendingUp,
  LayoutGrid,
  Megaphone,
  GripHorizontal,
  Minus,
  Scan,
} from "lucide-react";
import {
  queue,
  result,
  evaluate,
  type Settings,
  type Range,
  type Decision,
} from "@/lib/ads/model";
import type { AdsBrand, Workspace } from "@/lib/ads/server";
import "./workspace.css";
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const money = (n: number | null | undefined, c = "PEN") =>
  n == null
    ? "—"
    : new Intl.NumberFormat("es-PE", {
        style: "currency",
        currency: c || "PEN",
        maximumFractionDigits: 2,
      }).format(n);
const count = (n: number | null | undefined) =>
  n == null ? "—" : new Intl.NumberFormat("es-PE").format(n);
const at = (s: string) =>
  new Date(s).toLocaleString("es-PE", {
    timeZone: "America/Lima",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const labels = { mensajes: "conversación", leads: "lead", compras: "compra" };
async function json(r: Response) {
  const d = await r.json();
  if (!r.ok) throw Error(d.error || "No se pudo completar. Intenta otra vez.");
  return d;
}
export function AdsWorkspace({
  brands,
  initialSlug,
}: {
  brands: AdsBrand[];
  initialSlug: string;
}) {
  const [slug, setSlug] = useState(initialSlug);
  const change = (s: string) => {
    setSlug(s);
    history.replaceState(null, "", `/ads?marca=${encodeURIComponent(s)}`);
  };
  return (
    <div className="ads-app">
      <div className="ads-main">
        <div className="ads-account-bar">
          <div className="ads-product">
            <span className="ads-product-icon">
              <Megaphone size={22} />
            </span>
            <div>
              <strong>Ads</strong>
              <span>Distinto Studio</span>
            </div>
          </div>
          <label className="ads-account-picker" htmlFor="ads-brand">
            <span>Cuenta / marca</span>
            <select
              id="ads-brand"
              value={slug}
              onChange={(e) => change(e.target.value)}
              disabled={!brands.length}
            >
              {!brands.length && (
                <option value="">Sin marcas disponibles</option>
              )}
              {brands.map((b) => (
                <option key={b.id} value={b.slug}>
                  {b.nombre}
                </option>
              ))}
            </select>
          </label>
          <span className="ads-account-status">
            {brands.find((b) => b.slug === slug)?.ad_account_id
              ? "Meta conectada"
              : "Conexión pendiente"}
          </span>
        </div>
        {slug ? (
          <BrandWorkspace key={slug} slug={slug} />
        ) : (
          <p>No tienes marcas disponibles.</p>
        )}
      </div>
    </div>
  );
}
function BrandWorkspace({ slug }: { slug: string }) {
  const [range, setRange] = useState<Range>(() => ({
    since: today().slice(0, 7) + "-01",
    until: today(),
  }));
  const [w, setW] = useState<Workspace | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [tab, setTab] = useState("resumen"),
    [chatView, setChatView] = useState<"closed" | "open" | "minimized">(
      "closed",
    ),
    [upload, setUpload] = useState(false),
    [decisions, setDecisions] = useState<Decision[] | null>(null);
  const generation = useRef(0);
  const reload = useCallback(async () => {
    const n = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const data = await fetch(
        `/api/ads?${new URLSearchParams({ marca: slug, ...range })}`,
        { cache: "no-store" },
      ).then(json);
      if (n === generation.current) setW(data);
    } catch (e) {
      if (n === generation.current) {
        setW(null);
        setError((e as Error).message);
      }
    } finally {
      if (n === generation.current) setLoading(false);
    }
  }, [slug, range]);
  // A range change starts an external request; the generation guard rejects late responses.
  useEffect(() => {
    const ref = generation;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Start the range-scoped network request.
    void reload();
    return () => {
      ref.current++;
    };
  }, [reload]);
  useEffect(() => {
    const on = () => {
      if (!document.hidden && !busy && !upload) void reload();
    };
    window.addEventListener("focus", on);
    return () => window.removeEventListener("focus", on);
  }, [reload, busy, upload]);
  async function action(data: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const d = await fetch("/api/ads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, marca: slug }),
      }).then(json);
      if (d.decisions) setDecisions(d.decisions);
      await reload();
      setNotice(
        data.action === "refresh"
          ? "Métricas actualizadas."
          : data.action === "simulate"
            ? "Simulación lista. No se modificó ningún anuncio."
            : "Guardado.",
      );
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const s = w?.snapshot,
    c = s?.currency || w?.budgetCurrency || "PEN",
    r = s ? result(s.totals, w!.settings) : null;
  const active = s?.ads.filter((a) => a.status === "ACTIVE").length ?? null,
    ready = w ? queue(w.contents, w.settings) : [];
  return (
    <>
      <header className="ads-header">
        <div>
          <p className="ads-eyebrow">CENTRO DE PUBLICIDAD</p>
          <h1>{w?.brand.nombre || "Ads"}</h1>
          <p>Del contenido a resultados que puedes medir.</p>
        </div>
        <button
          className="ads-chat-toggle"
          aria-label="Asistente Ads"
          onClick={() => setChatView("open")}
        >
          <MessageSquare size={18} />
          Asistente Ads
        </button>
      </header>
      <div className="ads-toolbar">
        <div className="ads-dates">
          <label>
            Desde
            <input
              aria-label="Desde"
              type="date"
              value={range.since}
              max={range.until}
              disabled={busy}
              onChange={(e) => setRange({ ...range, since: e.target.value })}
            />
          </label>
          <span>—</span>
          <label>
            Hasta
            <input
              aria-label="Hasta"
              type="date"
              value={range.until}
              min={range.since}
              max={today()}
              disabled={busy}
              onChange={(e) => setRange({ ...range, until: e.target.value })}
            />
          </label>
        </div>
        <div className="ads-toolbar-actions">
          <button
            disabled={busy || loading || !w?.binding?.accountId}
            onClick={() => action({ action: "refresh", range })}
          >
            <RefreshCw size={16} className={busy ? "ads-spin" : ""} />
            Consultar Meta
          </button>
          <button
            className="ads-primary"
            disabled={!w?.canManage}
            onClick={() => setUpload(true)}
          >
            <Plus size={16} />
            Nuevo video
          </button>
        </div>
      </div>
      {error && (
        <div role="alert" className="ads-alert">
          {error}
          <button onClick={() => reload()}>Reintentar</button>
        </div>
      )}
      {notice && (
        <p role="status" className="ads-notice">
          {notice}
        </p>
      )}
      {w && !w.binding?.accountId && (
        <div className="ads-banner">
          <div>
            <strong>Conecta la cuenta de anuncios de esta marca</strong>
            <p>
              Los contenidos ya aparecen aquí. Las métricas llegarán al asignar
              su cuenta de Meta.
            </p>
          </div>
          <Link href={`/marca/${slug}/metricas`}>
            Elegir cuenta <ArrowUpRight size={16} />
          </Link>
        </div>
      )}
      <nav className="ads-tabs" aria-label="Vistas Ads">
        {[
          ["resumen", "Resumen", LayoutGrid],
          ["contenidos", "Contenidos", Video],
          ["campanas", "Campañas", Megaphone],
          ["reglas", "Automatización", SlidersHorizontal],
          ["actividad", "Actividad", Activity],
        ].map(([id, title, Icon]) => (
          <button
            key={id as string}
            aria-current={tab === id ? "page" : undefined}
            className={tab === id ? "active" : ""}
            onClick={() => setTab(id as string)}
          >
            {typeof Icon !== "string" && <Icon size={16} />}
            <span>{title as string}</span>
            {id === "contenidos" && ready.length > 0 && <b>{ready.length}</b>}
          </button>
        ))}
      </nav>
      {loading && !w ? (
        <div className="ads-empty">
          <RefreshCw className="ads-spin" />
          Cargando tu espacio de Ads…
        </div>
      ) : (
        w && (
          <>
            {tab === "resumen" && (
              <>
                <div className="ads-metrics">
                  <Metric
                    title="Inversión"
                    value={money(s?.totals.spend, c)}
                    detail={
                      s
                        ? `${c} · periodo seleccionado`
                        : "Consulta Meta para cargar datos"
                    }
                  />
                  <Metric
                    title="Conversaciones de anuncios"
                    value={count(s?.totals.conversations)}
                    detail="Atribuidas por Meta · no son todos los mensajes"
                  />
                  <Metric
                    title={`Costo por ${labels[w.settings.objective]}`}
                    value={money(
                      r && s?.totals.spend != null ? s.totals.spend / r : null,
                      c,
                    )}
                    detail="Según el objetivo de esta marca"
                  />
                  <Metric
                    title="Anuncios activos"
                    value={count(active)}
                    detail={`${ready.length} contenidos listos en la cola`}
                  />
                </div>
                <div className="ads-overview-grid">
                  <section className="ads-panel">
                    <div className="ads-section-head">
                      <div>
                        <h2>Conversaciones por día</h2>
                        <p>
                          {s
                            ? `${s.accountName} · horario ${s.timezone}`
                            : "Datos de la cuenta publicitaria"}
                        </p>
                      </div>
                      <span className="ads-badge">Meta Ads</span>
                    </div>
                    <DailyChart snapshot={s} />
                    <div className="ads-submetrics">
                      <span>
                        Alcance <strong>{count(s?.totals.reach)}</strong>
                      </span>
                      <span>
                        Clics <strong>{count(s?.totals.clicks)}</strong>
                      </span>
                      <span>
                        CTR{" "}
                        <strong>
                          {s?.totals.ctr == null
                            ? "—"
                            : s.totals.ctr.toFixed(2) + "%"}
                        </strong>
                      </span>
                      <span>
                        Frecuencia{" "}
                        <strong>
                          {s?.totals.frequency?.toFixed(2) ?? "—"}
                        </strong>
                      </span>
                    </div>
                  </section>
                  <section className="ads-panel ads-next">
                    <p className="ads-eyebrow">SIGUIENTE PASO</p>
                    <div className="ads-next-number">
                      {ready.length}
                      <span>contenidos aprobados</span>
                    </div>
                    <p>
                      Se incorporan desde Publicaciones cuando son anuncios,
                      están editados y aprobados.
                    </p>
                    <div className="ads-flow">
                      <span>Contenido</span>
                      <ChevronRight size={14} />
                      <span>Prueba</span>
                      <ChevronRight size={14} />
                      <span>Ganador</span>
                    </div>
                    <button onClick={() => setTab("contenidos")}>
                      Revisar la cola
                      <ArrowUpRight size={17} />
                    </button>
                    <small>Publicación automática apagada</small>
                  </section>
                </div>
                <section className="ads-panel">
                  <div className="ads-section-head">
                    <div>
                      <h2>¿Qué pasa después del mensaje?</h2>
                      <p>Cada resultado conserva su fuente y periodo.</p>
                    </div>
                  </div>
                  <div className="ads-integrations">
                    <Integration
                      title="Mensajes totales"
                      status="Pendiente de conectar"
                      text="WhatsApp, Instagram y Messenger necesitan sus canales conectados. No se confunden con las conversaciones atribuidas a Ads."
                    />
                    {slug === "oral-bueaty" ? (
                      <Integration
                        title="Oral Beauty · citas y asistencias"
                        status={
                          w.integrations.clinic?.at
                            ? "Registro disponible"
                            : "Sin lectura del sistema"
                        }
                        text={
                          w.integrations.clinic?.totals
                            ? `${w.integrations.clinic.totals.appointments} citas · ${w.integrations.clinic.totals.attended} asistencias · ${w.integrations.clinic.totals.started} tratamientos iniciados. Mes ${w.integrations.clinic.month}, actualizado ${at(w.integrations.clinic.at!)}. Incluye las sedes del reporte 360.`
                            : "El reporte 360 permite revisar citas y asistencias por anuncio."
                        }
                        href={`/marca/${slug}/estrategia`}
                      />
                    ) : slug === "little-joe" ? (
                      <>
                        <Integration
                          title="Shopify"
                          status={
                            w.integrations.shopify
                              ? "Conexión existente"
                              : "Pendiente"
                          }
                          text="Ventas disponibles en Reportes. Falta atribuirlas por anuncio y separar la tienda compartida; no se presentan como ROAS de Ads."
                          href="/reportes"
                        />
                        <Integration
                          title="Kommo"
                          status="Pendiente de conectar"
                          text="Al conectar el CRM podremos distinguir contactos, ventas y seguimiento, sin duplicar pedidos de Shopify."
                        />
                      </>
                    ) : (
                      <Integration
                        title="Ventas y resultados del negocio"
                        status="Sin seguimiento conectado"
                        text="Puedes evaluar conversaciones y costo. Las ventas no registradas se muestran sin datos, nunca como cero."
                      />
                    )}
                  </div>
                </section>
              </>
            )}
            {tab === "contenidos" && (
              <section className="ads-panel">
                <div className="ads-section-head">
                  <div>
                    <h2>Tu biblioteca de anuncios</h2>
                    <p>
                      La aprobación viene de Contenidos. No cambia su estado de
                      publicación orgánica.
                    </p>
                  </div>
                  <Link href="/publicaciones">
                    Ver contenidos
                    <ArrowUpRight size={16} />
                  </Link>
                </div>
                <div className="ads-pipeline">
                  {[
                    [
                      "En preparación",
                      w.contents.filter(
                        (x) => !x.edited || !x.approved || x.changed,
                      ).length,
                    ],
                    ["Listos para probar", ready.length],
                    [
                      "En prueba",
                      w.contents.filter((x) => x.stage === "prueba").length,
                    ],
                    [
                      "Ganadores",
                      w.contents.filter((x) => x.stage === "ganador").length,
                    ],
                  ].map(([label, n]) => (
                    <div key={label}>
                      <strong>{n}</strong>
                      <span>{label}</span>
                    </div>
                  ))}
                </div>
                {!w.contents.length ? (
                  <div className="ads-empty">
                    <Video />
                    <h3>Aquí llegarán tus videos para Ads</h3>
                    <p>
                      En Publicaciones, selecciona el objetivo “Anuncio”. Cuando
                      esté editado y aprobado entrará a la cola.
                    </p>
                    <button
                      onClick={() => setUpload(true)}
                      disabled={!w.canManage}
                    >
                      Agregar un video
                    </button>
                  </div>
                ) : (
                  <div className="ads-content-grid">
                    {w.contents.map((item) => {
                      const q = ready.find((x) => x.id === item.id);
                      return (
                        <article key={item.id} className="ads-content-card">
                          <div className="ads-content-preview">
                            {item.thumbnail ? (
                              <img src={item.thumbnail} alt="" loading="lazy" />
                            ) : (
                              <Video size={32} />
                            )}
                            <span className="ads-badge">
                              {item.adId
                                ? item.stage
                                : item.changed
                                  ? "Versión por revisar"
                                  : q
                                    ? q.queueState
                                    : "En preparación"}
                            </span>
                            {item.url && (
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`Ver ${item.nombre}`}
                              >
                                <Play size={20} />
                              </a>
                            )}
                          </div>
                          <div className="ads-content-body">
                            <h3>{item.nombre}</h3>
                            <div className="ads-checks">
                              <span data-ok={item.edited}>
                                <Check size={13} />
                                Editado
                              </span>
                              <span data-ok={item.approved && !item.changed}>
                                <Check size={13} />
                                Aprobado
                              </span>
                            </div>
                            {item.changed && (
                              <p>
                                El archivo o copy cambió. Revisa la versión y
                                vuelve a marcar Aprobado en Contenidos.
                              </p>
                            )}
                            <div className="ads-card-actions">
                              <Link href={`/publicaciones/${item.id}`}>
                                Abrir contenido
                                <ArrowUpRight size={14} />
                              </Link>
                              {w.canManage &&
                              item.approved &&
                              !item.changed &&
                              s?.ads.length ? (
                                <details>
                                  <summary>Vincular anuncio</summary>
                                  <select
                                    aria-label={`Anuncio de ${item.nombre}`}
                                    defaultValue=""
                                    onChange={(e) =>
                                      e.target.value &&
                                      action({
                                        action: "link",
                                        marca: slug,
                                        range,
                                        contentId: item.id,
                                        fingerprint: item.fingerprint,
                                        adId: e.target.value,
                                        stage: "prueba",
                                      })
                                    }
                                  >
                                    <option value="">Anuncio existente…</option>
                                    {s.ads.map((a) => (
                                      <option key={a.id} value={a.id}>
                                        {a.name}
                                      </option>
                                    ))}
                                  </select>
                                  <small>
                                    Solo vincula el registro; no activa Ads.
                                  </small>
                                </details>
                              ) : null}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
            {tab === "campanas" && (
              <section className="ads-panel">
                <div className="ads-section-head">
                  <div>
                    <h2>Campañas y anuncios</h2>
                    <p>
                      Estado real de Meta. Los resultados corresponden al rango
                      elegido.
                    </p>
                  </div>
                </div>
                {!s ? (
                  <div className="ads-empty">
                    Pulsa “Consultar Meta” para ver tus campañas.
                  </div>
                ) : !s.ads.length ? (
                  <div className="ads-empty">
                    Meta no reporta anuncios para este periodo.
                  </div>
                ) : (
                  [...new Set(s.ads.map((a) => a.campaignId))].map((id) => (
                    <div className="ads-campaign" key={id}>
                      <h3>
                        {s.ads.find((a) => a.campaignId === id)?.campaign ||
                          "Sin campaña identificada"}
                      </h3>
                      {s.ads
                        .filter((a) => a.campaignId === id)
                        .map((a) => (
                          <div className="ads-ad-row" key={a.id}>
                            {a.image ? (
                              <img src={a.image} alt="" loading="lazy" />
                            ) : (
                              <span className="ads-ad-placeholder">
                                <Video size={20} />
                              </span>
                            )}
                            <div className="ads-ad-name">
                              <strong>{a.name}</strong>
                              <small>{a.adset}</small>
                              <span className="ads-badge">
                                {(
                                  {
                                    ACTIVE: "Activo",
                                    PAUSED: "Pausado",
                                    CAMPAIGN_PAUSED: "Campaña pausada",
                                    ADSET_PAUSED: "Conjunto pausado",
                                    DISAPPROVED: "Rechazado",
                                    PENDING_REVIEW: "En revisión",
                                  } as Record<string, string>
                                )[a.status] || a.status}
                              </span>
                            </div>
                            <div>
                              <small>Inversión</small>
                              <strong>{money(a.metrics.spend, c)}</strong>
                            </div>
                            <div>
                              <small>Conversaciones</small>
                              <strong>{count(a.metrics.conversations)}</strong>
                            </div>
                            <a
                              aria-label={`Ver ${a.name} en Meta`}
                              target="_blank"
                              rel="noreferrer"
                              href={`https://adsmanager.facebook.com/adsmanager/manage/ads?act=${s.accountId}&selected_ad_ids=${a.id}`}
                            >
                              <ArrowUpRight size={18} />
                            </a>
                          </div>
                        ))}
                    </div>
                  ))
                )}
              </section>
            )}
            {tab === "reglas" && (
              <Rules
                key={`${w.brand.id}:${w.revision}`}
                w={w}
                busy={busy}
                onSave={(settings) =>
                  action({ action: "settings", settings, revision: w.revision })
                }
                onSimulate={() => action({ action: "simulate", range })}
                decisions={
                  decisions ?? evaluate(s ?? null, w.settings, w.loadedAt)
                }
              />
            )}
            {tab === "actividad" && (
              <section className="ads-panel">
                <h2>Historial de decisiones</h2>
                <p>
                  Quién configura y qué propone la simulación quedan
                  registrados. No se ejecutan cambios en Meta.
                </p>
                {w.activity.length ? (
                  w.activity.map((a) => (
                    <details className="ads-history" key={a.id}>
                      <summary>
                        <span>
                          {a.action} · {a.actor_name}
                        </span>
                        <time>{at(a.created_at)}</time>
                      </summary>
                      {a.action === "Simulación" ? (
                        <p>
                          {a.detail.decisions?.length ?? 0} anuncios evaluados.{" "}
                          {a.detail.execution}
                        </p>
                      ) : (
                        <p>
                          {a.detail.execution ||
                            `Etapa: ${a.detail.stage ?? "configuración actualizada"}`}
                        </p>
                      )}
                    </details>
                  ))
                ) : (
                  <div className="ads-empty">
                    Todavía no hay decisiones registradas.
                  </div>
                )}
              </section>
            )}
            <footer className="ads-footer">
              <span>
                {s
                  ? `Última lectura: ${at(s.at)} · ${s.currency}`
                  : "Sin lectura de Meta para este rango"}
                {s && w.loadedAt - Date.parse(s.at) > 3600000
                  ? " · Actualización pendiente"
                  : ""}
              </span>
              <span>
                {range.until === today()
                  ? "Hoy está en curso · datos provisionales"
                  : "Meta puede ajustar la atribución posteriormente"}
              </span>
            </footer>
          </>
        )
      )}
      {upload && w && (
        <Upload
          slug={slug}
          onClose={() => setUpload(false)}
          onSaved={() => {
            setUpload(false);
            void reload();
            setTab("contenidos");
            setNotice("Video agregado a Contenidos. Falta su aprobación.");
          }}
        />
      )}
      {chatView !== "closed" && w && (
        <AgentChat
          w={w}
          range={range}
          minimized={chatView === "minimized"}
          onMinimize={() => setChatView("minimized")}
          onRestore={() => setChatView("open")}
          onClose={() => setChatView("closed")}
          onRefresh={() => reload()}
        />
      )}
    </>
  );
}
function Metric({
  title,
  value,
  detail,
}: {
  title: string;
  value: string;
  detail: string;
}) {
  return (
    <article>
      <span>{title}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}
function Integration({
  title,
  status,
  text,
  href,
}: {
  title: string;
  status: string;
  text: string;
  href?: string;
}) {
  return (
    <article>
      <h3>{title}</h3>
      <span className="ads-badge">{status}</span>
      <p>{text}</p>
      {href && (
        <Link href={href}>
          Ver detalle
          <ArrowUpRight size={15} />
        </Link>
      )}
    </article>
  );
}
function DailyChart({
  snapshot: s,
}: {
  snapshot: Workspace["snapshot"] | undefined;
}) {
  if (!s)
    return (
      <div className="ads-chart-empty">
        <TrendingUp size={28} />
        <p>Consulta Meta para ver la evolución diaria.</p>
      </div>
    );
  const days = [];
  for (
    let t = Date.parse(s.range.since);
    t <= Date.parse(s.range.until);
    t += 86400000
  ) {
    const date = new Date(t).toISOString().slice(0, 10),
      row = s.daily.find((x) => x.date === date);
    days.push({ date, n: row ? row.conversations : 0 });
  }
  const max = Math.max(1, ...days.map((x) => x.n ?? 0));
  return (
    <>
      <div
        className="ads-chart"
        role="img"
        aria-label="Conversaciones atribuidas por día"
      >
        <div className="ads-chart-scale">
          <span>{max}</span>
          <span>0</span>
        </div>
        {days.map((x) => (
          <div
            className="ads-bar-wrap"
            key={x.date}
            title={`${x.date}: ${x.n === null ? "sin dato" : x.n + " conversaciones"}`}
          >
            <div
              className="ads-bar"
              style={{
                height:
                  x.n === null ? "3px" : `${Math.max(1, (x.n / max) * 100)}%`,
                opacity: x.n === null ? 0.25 : 1,
              }}
            />
            <small>{days.length <= 14 ? x.date.slice(8) : ""}</small>
          </div>
        ))}
      </div>
      <details className="ads-chart-table">
        <summary>Ver cifras por día</summary>
        <div>
          {days.map((x) => (
            <p key={x.date}>
              <span>{x.date}</span>
              <strong>{count(x.n)}</strong>
            </p>
          ))}
        </div>
      </details>
    </>
  );
}
function Rules({
  w,
  busy,
  onSave,
  onSimulate,
  decisions,
}: {
  w: Workspace;
  busy: boolean;
  onSave: (s: Settings) => Promise<boolean>;
  onSimulate: () => unknown;
  decisions: Decision[];
}) {
  const [s, set] = useState(w.settings);
  const field = (key: keyof Settings, value: unknown) =>
    set((old) => ({ ...old, [key]: value }));
  const dirty = JSON.stringify(s) !== JSON.stringify(w.settings);
  return (
    <>
      <section className="ads-panel">
        <div className="ads-section-head">
          <div>
            <h2>Pruebas, ganadores y escalamiento</h2>
            <p>
              Primero define las reglas. Puedes simular con datos reales antes
              de habilitar ejecución.
            </p>
          </div>
          <span className="ads-badge">
            <PauseCircle size={14} />
            Gasto automático apagado
          </span>
        </div>
        <div className="ads-banner">
          <div>
            <strong>
              La simulación no publica, pausa ni aumenta presupuestos
            </strong>
            <p>
              El modo automático requiere topes confirmados y habilitar la
              ejecución de Meta. No hay un porcentaje universal que evite
              reiniciar el aprendizaje.
            </p>
          </div>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void onSave(s);
          }}
        >
          <fieldset disabled={!w.canManage || busy}>
            <div className="ads-rule-grid">
              <label>
                Objetivo principal
                <select
                  value={s.objective}
                  onChange={(e) => field("objective", e.target.value)}
                >
                  <option value="mensajes">Conversaciones</option>
                  <option value="leads">Leads</option>
                  <option value="compras">Compras atribuidas</option>
                </select>
              </label>
              <label>
                Modo
                <select
                  value={s.mode}
                  onChange={(e) => field("mode", e.target.value)}
                >
                  <option value="off">Apagado</option>
                  <option value="simulate">Simulación</option>
                </select>
              </label>
              {(
                [
                  {
                    key: "monthlyCap",
                    label: "Tope mensual autorizado",
                    min: 1,
                    max: 10000000,
                    step: 0.01,
                  },
                  {
                    key: "targetCost",
                    label: "Costo objetivo por resultado",
                    min: 0.01,
                    max: 1000000,
                    step: 0.01,
                  },
                  {
                    key: "testShare",
                    label: "Presupuesto para pruebas (%)",
                    min: 5,
                    max: 50,
                  },
                  {
                    key: "maxTests",
                    label: "Máximo de pruebas a la vez",
                    min: 1,
                    max: 10,
                  },
                  {
                    key: "minResults",
                    label: "Resultados mínimos para evaluar",
                    min: 10,
                    max: 1000,
                  },
                  {
                    key: "minDays",
                    label: "Días completos mínimos",
                    min: 3,
                    max: 30,
                  },
                  {
                    key: "cooldownHours",
                    label: "Horas entre ajustes",
                    min: 24,
                    max: 168,
                  },
                  {
                    key: "maxIncreasePercent",
                    label: "Aumento máximo por ajuste (%)",
                    min: 1,
                    max: 30,
                  },
                ] as const
              ).map((f) => (
                <label key={f.key}>
                  {f.label}
                  <input
                    type="number"
                    min={f.min}
                    max={f.max}
                    step={"step" in f ? f.step : 1}
                    value={s[f.key] ?? ""}
                    placeholder="Pendiente de definir"
                    onChange={(e) =>
                      field(
                        f.key,
                        e.target.value === "" ? null : Number(e.target.value),
                      )
                    }
                  />
                </label>
              ))}
            </div>
            <p className="ads-muted">
              Importes en{" "}
              {w.snapshot?.currency ||
                w.budgetCurrency ||
                "la moneda de la cuenta Meta"}
              . Presupuesto existente del mes:{" "}
              {w.budget == null
                ? "sin registrar"
                : money(
                    w.budget,
                    w.budgetCurrency || w.snapshot?.currency || "PEN",
                  )}
              . El tope limita una futura automatización; no cambia este
              presupuesto.
            </p>
            <div className="ads-toggles">
              <label>
                <input
                  type="checkbox"
                  checked={s.redistribute}
                  onChange={(e) => field("redistribute", e.target.checked)}
                />
                Redistribuir entre pruebas y ganadores
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={s.increase}
                  onChange={(e) => field("increase", e.target.checked)}
                />
                Permitir aumentos dentro del tope mensual
              </label>
            </div>
            <div className="ads-form-actions">
              <button className="ads-primary" disabled={busy || !dirty}>
                Guardar reglas
              </button>
              <button
                type="button"
                disabled={busy || dirty || !w.snapshot}
                onClick={onSimulate}
              >
                <Play size={15} />
                Simular decisiones
              </button>
            </div>
          </fieldset>
        </form>
      </section>
      <section className="ads-panel">
        <h2>Evaluación de anuncios</h2>
        <p>
          Un candidato no es un ganador garantizado. Falta revisar calidad del
          resultado y demora de atribución antes de ejecutar.
        </p>
        {decisions.length ? (
          decisions.map((d) => (
            <div className="ads-decision" key={d.adId}>
              <span className="ads-badge">
                {d.action === "candidato"
                  ? "Candidato a escalar"
                  : d.action === "revisar"
                    ? "Revisar"
                    : "Esperar"}
              </span>
              <div>
                <strong>{d.name}</strong>
                <p>{d.reason}</p>
              </div>
            </div>
          ))
        ) : (
          <div className="ads-empty">
            Consulta Meta para evaluar los anuncios.
          </div>
        )}
      </section>
    </>
  );
}
function Upload({
  slug,
  onClose,
  onSaved,
}: {
  slug: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    form.set("marca", slug);
    setBusy(true);
    setError("");
    try {
      await fetch("/api/ads/media", { method: "POST", body: form }).then(json);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="ads-modal-backdrop" onClick={() => !busy && onClose()}>
      <section
        className="ads-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ads-upload-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          aria-label="Cerrar"
          className="ads-close"
          disabled={busy}
          onClick={onClose}
        >
          <X />
        </button>
        <h2 id="ads-upload-title">Nuevo video para Ads</h2>
        <p>
          Se guardará en Publicaciones como Anuncio, editado y pendiente de
          aprobación.
        </p>
        <form onSubmit={submit}>
          <label>
            Nombre del video
            <input name="nombre" required maxLength={200} autoFocus />
          </label>
          <label>
            Copy
            <textarea name="copy" maxLength={10000} rows={3} />
          </label>
          <label>
            Video final
            <input
              name="file"
              type="file"
              accept="video/mp4,video/quicktime,video/webm"
            />
          </label>
          <p className="ads-muted">
            Hasta 50 MB. Para un archivo más grande, pega su enlace HTTPS.
          </p>
          <label>
            O enlace del video
            <input
              name="url"
              type="url"
              placeholder="https://drive.google.com/…"
            />
          </label>
          {error && (
            <p role="alert" className="ads-alert">
              {error}
            </p>
          )}
          <button disabled={busy} className="ads-primary">
            {busy ? "Guardando video…" : "Agregar a contenidos"}
          </button>
        </form>
      </section>
    </div>
  );
}
function AgentChat({
  w,
  range,
  minimized,
  onMinimize,
  onRestore,
  onClose,
  onRefresh,
}: {
  w: Workspace;
  range: Range;
  minimized: boolean;
  onMinimize: () => void;
  onRestore: () => void;
  onClose: () => void;
  onRefresh: () => unknown;
}) {
  const [prompt, setPrompt] = useState(""),
    [pendingPrompt, setPendingPrompt] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [history, setHistory] = useState(w.chat);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const frame = useRef<HTMLElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const restore = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const move = useCallback((dx: number, dy: number) => {
    const rect = frame.current?.getBoundingClientRect();
    if (!rect) return;
    const view = window.visualViewport;
    const left = view?.offsetLeft || 0,
      top = view?.offsetTop || 0;
    const right = left + (view?.width || window.innerWidth);
    const bottom = top + (view?.height || window.innerHeight);
    const x = Math.max(
      left + 10 - rect.left,
      Math.min(dx, right - 10 - rect.right),
    );
    const y = Math.max(
      top + 10 - rect.top,
      Math.min(dy, bottom - 10 - rect.bottom),
    );
    setPosition((p) => ({ x: p.x + x, y: p.y + y }));
  }, []);
  useEffect(() => {
    if (minimized) {
      restore.current?.focus({ preventScroll: true });
      return;
    }
    const fit = () => {
      const view = window.visualViewport;
      frame.current?.style.setProperty(
        "--ads-viewport-height",
        `${view?.height || window.innerHeight}px`,
      );
      move(0, 0);
    };
    const raf = requestAnimationFrame(() => {
      fit();
      if (window.innerWidth > 600)
        input.current?.focus({ preventScroll: true });
    });
    window.addEventListener("resize", fit);
    window.visualViewport?.addEventListener("resize", fit);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
      window.visualViewport?.removeEventListener("resize", fit);
    };
  }, [minimized, move]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [history.length, busy, minimized]);
  function startDrag(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function moveDrag(e: ReactPointerEvent<HTMLButtonElement>) {
    if (!drag.current) return;
    move(e.clientX - drag.current.x, e.clientY - drag.current.y);
    drag.current = { x: e.clientX, y: e.clientY };
  }
  function moveWithKeys(e: ReactKeyboardEvent<HTMLButtonElement>) {
    const step: Record<string, [number, number]> = {
      ArrowLeft: [-24, 0],
      ArrowRight: [24, 0],
      ArrowUp: [0, -24],
      ArrowDown: [0, 24],
    };
    if (step[e.key]) {
      e.preventDefault();
      move(...step[e.key]);
    }
    if (e.key === "Home") {
      e.preventDefault();
      setPosition({ x: 0, y: 0 });
    }
  }
  async function send(e: FormEvent) {
    e.preventDefault();
    if (busy || !prompt.trim()) return;
    const message = prompt.trim();
    setPendingPrompt(message);
    setPrompt("");
    setBusy(true);
    setError("");
    try {
      const d = await fetch("/api/ads/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marca: w.brand.slug, prompt: message, range }),
      }).then(json);
      setHistory((old) => [...old, d.message]);
      void onRefresh();
    } catch (e) {
      setPrompt(message);
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setPendingPrompt("");
    }
  }
  if (minimized)
    return (
      <div className="ads-chat-dock">
        <button
          ref={restore}
          onClick={onRestore}
          aria-label="Restaurar asistente Ads"
        >
          <span className="ads-agent-icon">
            <MessageSquare size={19} />
          </span>
          <span>
            <strong>Asistente Ads</strong>
            <small>{busy ? "Claude está respondiendo…" : w.brand.nombre}</small>
          </span>
          {busy && <RefreshCw className="ads-spin" size={15} />}
        </button>
        <button onClick={onClose} aria-label="Cerrar asistente">
          <X size={17} />
        </button>
      </div>
    );
  return (
    <aside
      ref={frame}
      className="ads-chat ads-chat-floating"
      style={{
        transform: `translate(calc(-50% + ${position.x}px), calc(-50% + ${position.y}px))`,
      }}
      role="dialog"
      aria-label="Asistente Ads"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onMinimize();
        }
      }}
    >
      <header>
        <button
          className="ads-chat-drag"
          aria-label="Mover asistente"
          title="Arrastra para mover · Flechas para ajustar · Inicio para centrar"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={() => {
            drag.current = null;
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
          onKeyDown={moveWithKeys}
        >
          <span className="ads-agent-icon">
            <MessageSquare size={20} />
          </span>
          <span className="ads-chat-heading">
            <strong>Asistente Ads</strong>
            <small>{w.brand.nombre}</small>
          </span>
          <GripHorizontal size={17} className="ads-chat-grip" />
        </button>
        <div className="ads-chat-controls">
          <button
            onClick={() => setPosition({ x: 0, y: 0 })}
            aria-label="Centrar asistente"
            title="Centrar"
          >
            <Scan size={17} />
          </button>
          <button
            onClick={onMinimize}
            aria-label="Minimizar asistente"
            title="Minimizar"
          >
            <Minus size={18} />
          </button>
          <button
            onClick={onClose}
            aria-label="Cerrar asistente"
            title="Cerrar"
          >
            <X size={18} />
          </button>
        </div>
      </header>
      <div className="ads-chat-log" ref={log}>
        <div className="ads-agent-welcome">
          <h3>Pídelo aquí. Sigue viendo tus anuncios.</h3>
          <p>
            Mueve esta ventana y revisa el panel mientras conversamos. Analizo
            resultados y preparo propuestas; la ejecución en Meta sigue apagada.
          </p>
        </div>
        {!w.agentReady && (
          <p className="ads-alert">
            La conexión aislada con Claude aún no está configurada.
          </p>
        )}
        {history.map((m) => (
          <div key={m.id}>
            <div className="ads-message user">{m.prompt}</div>
            <div className="ads-message">
              {m.answer ||
                (m.state === "pending"
                  ? "Respuesta en proceso…"
                  : "No se completó esta respuesta.")}
            </div>
          </div>
        ))}
        {busy && (
          <>
            <div className="ads-message user">{pendingPrompt}</div>
            <p role="status" className="ads-chat-thinking">
              <span />
              <span />
              <span />
              Claude está revisando esta marca…
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="ads-alert">
            {error}
          </p>
        )}
      </div>
      <form onSubmit={send}>
        <div className="ads-chat-prompts">
          {[
            "¿Qué anuncios debo revisar?",
            "Prepara una prueba con mis videos aprobados",
          ].map((p) => (
            <button
              type="button"
              key={p}
              disabled={busy}
              onClick={() => {
                setPrompt(p);
                input.current?.focus();
              }}
            >
              {p}
            </button>
          ))}
        </div>
        <textarea
          ref={input}
          aria-label="Mensaje al asistente"
          placeholder="Pide un análisis o una propuesta…"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          maxLength={3000}
          rows={2}
          disabled={busy}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button
          className="ads-primary"
          disabled={busy || !w.agentReady || !prompt.trim()}
        >
          <Send size={16} />
          {busy ? "Preparando respuesta…" : "Enviar"}
        </button>
        <small>Enter para enviar · Shift + Enter para otra línea</small>
      </form>
    </aside>
  );
}
