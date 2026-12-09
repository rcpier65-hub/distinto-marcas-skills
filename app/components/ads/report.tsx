"use client";
import {
  useEffect,
  useRef,
  useState,
  useCallback,
  type FormEvent,
} from "react";
import {
  RefreshCw,
  Download,
  ShoppingBag,
  MessageCircle,
  Wallet,
  BarChart3,
  Check,
  FileText,
} from "lucide-react";
import { computeDirecto } from "@/lib/reportes/directo";
import {
  labelMes,
  type MesRaw,
  type MesReporte,
} from "@/lib/reportes/typhouse";
import { reportedSales, type ClientSales } from "@/lib/reportes/client-sales";
import { ReportePdf } from "@/components/reportes/reporte-pdf";
import { ReportFunnel } from "./report-funnel";
import "./report.css";
const money = (v: number | null | undefined, c = "PEN") =>
  v == null
    ? "—"
    : new Intl.NumberFormat("es-PE", { style: "currency", currency: c }).format(
        v,
      );
const num = (v: number | null | undefined) =>
  v == null ? "—" : new Intl.NumberFormat("es-PE").format(v);
const stamp = (v?: string) =>
  v
    ? new Date(v).toLocaleString("es-PE", {
        timeZone: "America/Lima",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "Sin lectura";
type Data = {
  report: { slug: string; nombre: string; meses: MesReporte[] } | null;
  automatic: boolean;
  canEdit: boolean;
};
async function json(r: Response) {
  const d = await r.json();
  if (!r.ok) throw Error(d.error || "No se pudo cargar el reporte");
  return d;
}
export function AdsReport({
  slug,
  name,
  initialMonth,
}: {
  slug: string;
  name: string;
  initialMonth: string;
}) {
  const [month, setMonth] = useState(initialMonth),
    [data, setData] = useState<Data | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [maxMonth] = useState(() => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 7));
  const generation = useRef(0);
  const request = useCallback(
    (body: object) =>
      fetch("/api/ads/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marca: slug, mes: month, ...body }),
      }).then(json),
    [slug, month],
  );
  const get = useCallback(
    () =>
      fetch(
        `/api/ads/report?${new URLSearchParams({ marca: slug, mes: month })}`,
        { cache: "no-store" },
      ).then(json) as Promise<Data>,
    [slug, month],
  );
  useEffect(() => {
    const ref = generation;
    const n = ++ref.current;
    const run = async () => {
      setBusy(true);
      setError("");
      setNotice("");
      setData(null);
      try {
        let d = await get();
        if (n !== ref.current) return;
        setData(d);
        if (d.automatic) {
          const r = await request({ action: "refresh" });
          d = await get();
          if (n !== ref.current) return;
          setData(d);
          setNotice((r.avisos || []).join(" "));
        }
      } catch (e) {
        if (n === ref.current) setError((e as Error).message);
      } finally {
        if (n === ref.current) setBusy(false);
      }
    };
    void run();
    return () => {
      ref.current++;
    };
  }, [get, request]);
  const raw = data?.report?.meses.find((m) => m.mes === month),
    m = raw ? computeDirecto(raw) : null;
  const prevMonth = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1),
  )
    .toISOString()
    .slice(0, 7);
  const prevRaw = data?.report?.meses.find((m) => m.mes === prevMonth),
    prev = prevRaw ? computeDirecto(prevRaw) : null;
  const update = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await request({ action: "refresh", force: true });
      setData(await get());
      setNotice((r.avisos || []).join(" "));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = async (sales: ClientSales) => {
    setError("");
    try {
      await request({
        action: "sales",
        sales,
        expectedAt: raw?.extra?.cliente?.at ?? null,
      });
      setData(await get());
      setNotice(
        "Cifras del cliente guardadas. Shopify y WhatsApp recalculados.",
      );
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };
  const sales = raw ? reportedSales(raw) : null,
    hasWeb = slug === "little-joe",
    metaReady = m?.fuenteMeta !== "pendiente";
  return (
    <section className="ads-report" aria-label="Reporte mensual de ventas">
      <header className="ads-report-head">
        <div>
          <span className="ads-report-eyebrow">
            <FileText size={14} /> REPORTE MENSUAL
          </span>
          <h2>{labelMes(month)}</h2>
          <p>{name} · ventas, canales y resultados</p>
        </div>
        <div className="ads-report-tools">
          <label>
            Mes
            <input
              aria-label="Mes del reporte"
              type="month"
              value={month}
              max={maxMonth}
              onChange={(e) => e.target.value && setMonth(e.target.value)}
            />
          </label>
          {data?.automatic && (
            <button onClick={update} disabled={busy}>
              <RefreshCw size={16} className={busy ? "ads-spin" : ""} />
              {busy ? "Consultando…" : "Actualizar"}
            </button>
          )}
          {m && (
            <button
              onClick={() => {
                const t = document.title;
                document.title = `Reporte ${name} - ${labelMes(month)}`;
                window.print();
                setTimeout(() => {
                  document.title = t;
                }, 1000);
              }}
            >
              <Download size={16} />
              PDF
            </button>
          )}
        </div>
      </header>
      {busy && (
        <p className="ads-report-status" role="status">
          <RefreshCw size={14} className="ads-spin" />{" "}
          {hasWeb
            ? "Actualizando Shopify, Meta y tipo de cambio…"
            : "Actualizando Meta y tipo de cambio…"}
        </p>
      )}
      {error && (
        <p role="alert" className="ads-alert">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="ads-report-status">
          {notice}
        </p>
      )}
      {!m && !busy && (
        <div className="ads-panel ads-empty">
          Todavía no hay un reporte de ventas para este mes.
          {!data?.automatic &&
            " Las métricas de anuncios siguen disponibles en Resumen."}
        </div>
      )}
      {m && raw && (
        <>
          <div className="ads-report-kpis">
            <Kpi
              icon={<Wallet size={18} />}
              title="Ventas directas"
              value={money(m.solesTotales)}
              detail={`${num(m.pedidosTotales)} pedidos · informado por el cliente`}
              previous={prev?.solesTotales}
              current={m.solesTotales}
            />
            {hasWeb ? (
              <Kpi
                icon={<ShoppingBag size={18} />}
                title="Shopify · automático"
                value={money(m.solesWeb)}
                detail={`${num(m.pedidosWeb)} pedidos pagados · toda la tienda`}
                previous={prev?.solesWeb}
                current={m.solesWeb}
              />
            ) : (
              <Kpi icon={<ShoppingBag size={18} />} title="Pedidos directos" value={num(m.pedidosTotales)} detail="Reportados por el cliente" previous={prev?.pedidosTotales} current={m.pedidosTotales} />
            )}
            <Kpi
              icon={<MessageCircle size={18} />}
              title={hasWeb ? "WhatsApp · calculado" : "Conversaciones de anuncios"}
              value={hasWeb ? money(m.solesWhatsApp) : metaReady ? num(m.leads) : "—"}
              detail={hasWeb ? `${num(m.pedidosWhatsApp)} pedidos · directas menos Shopify` : "Atribuidas por Meta a esta marca"}
              previous={hasWeb ? prev?.solesWhatsApp : prev?.leads}
              current={hasWeb ? m.solesWhatsApp : m.leads}
            />
            <Kpi
              icon={<BarChart3 size={18} />}
              title="Inversión Meta"
              value={metaReady ? money(m.gastoAdsUsd, "USD") : "—"}
              detail={
                metaReady
                  ? `${num(m.leads)} conversaciones · campañas de ${name}`
                  : "Conexión pendiente"
              }
            />
          </div>
          <div className="ads-report-grid">
            <div className="ads-report-stack">
              <ReportFunnel current={m} previous={prev} hasWeb={hasWeb} />
              <section className="ads-panel">
                <div className="ads-section-head">
                  <h3>De la venta al canal</h3>
                  <span className="ads-badge">
                    {hasWeb ? "Shopify + WhatsApp" : "WhatsApp"}
                  </span>
                </div>
                <div className="ads-report-channels">
                  {(hasWeb
                    ? [
                        {
                          label: "Shopify",
                          value: m.solesWeb,
                          orders: m.pedidosWeb,
                        },
                        {
                          label: "WhatsApp",
                          value: m.solesWhatsApp,
                          orders: m.pedidosWhatsApp,
                        },
                      ]
                    : [
                        {
                          label: "Ventas Ads reportadas",
                          value: m.solesTotales,
                          orders: m.pedidosTotales,
                        },
                      ]
                  ).map((c) => (
                    <div key={c.label}>
                      <div>
                        <strong>{c.label}</strong>
                        <b>{money(c.value)}</b>
                        <small>{num(c.orders)} pedidos</small>
                      </div>
                      <div className="ads-report-track">
                        <span
                          style={{
                            width: `${m.solesTotales && c.value != null ? Math.min(100, (c.value / m.solesTotales) * 100) : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="ads-report-note">
                  {hasWeb
                    ? `WhatsApp = ${money(m.solesTotales)} de ventas directas − ${money(m.solesWeb)} de Shopify. La web ya está incluida en el total del cliente.`
                    : `${name} se mide con las ventas informadas por el cliente; no se le asignan pedidos de Shopify de TypHouse.`}
                </p>
                <div className="ads-report-mini">
                  <span>
                    <small>Ticket directo</small>
                    <b>{money(m.ticket)}</b>
                  </span>
                  <span>
                    <small>Ventas / inversión Ads</small>
                    <b>
                      {metaReady && m.roas != null
                        ? `${m.roas.toFixed(2)}×`
                        : "—"}
                    </b>
                  </span>
                  <span>
                    <small>Costo por mensaje</small>
                    <b>{metaReady ? money(m.costoMensaje) : "—"}</b>
                  </span>
                  <span>
                    <small>Ads en soles, con IGV</small>
                    <b>{metaReady ? money(m.gastoAdsSoles) : "—"}</b>
                  </span>
                </div>
                <small className="ads-report-note">
                  La relación ventas/inversión es un indicador comercial; no
                  equivale a compras atribuidas por Meta. TC{" "}
                  {m.tipoCambio.toFixed(3)} · IGV{" "}
                  {Math.round((raw.igv ?? 0.18) * 100)}%
                  {raw.extra?.fuenteTipoCambio === "anterior"
                    ? " · tipo de cambio anterior conservado"
                    : ""}
                  .
                </small>
              </section>
              <section className="ads-panel">
                <h3>El negocio completo</h3>
                <p className="ads-report-note">
                  Totales acumulados enviados por el cliente. Se muestran por
                  separado, no se suman entre sí.
                </p>
                <div className="ads-report-totals">
                  {[
                    { label: "Venta directa / Ads", value: sales?.direct },
                    {
                      label: "Con Falabella, ML y Rappi",
                      value: sales?.marketplaces,
                    },
                    { label: "Total · todos los canales", value: sales?.total },
                  ].map((r) => (
                    <div key={r.label}>
                      <small>{r.label}</small>
                      <strong>{money(r.value?.soles)}</strong>
                      <span>{num(r.value?.pedidos)} pedidos</span>
                    </div>
                  ))}
                </div>
                {!raw.extra?.reporteCliente && raw.extra?.canales?.length ? (
                  <details>
                    <summary>Otros totales registrados anteriormente</summary>
                    {raw.extra.canales.map((c) => (
                      <p key={c.etiqueta}>
                        {c.etiqueta}: {money(c.soles)}
                      </p>
                    ))}
                  </details>
                ) : null}
              </section>
              {hasWeb && m.topProductos.length > 0 && (
                <section className="ads-panel">
                  <h3>Lo más vendido en Shopify</h3>
                  <div className="ads-report-products">
                    {m.topProductos.map((p) => (
                      <div key={p.nombre}>
                        <span>{p.nombre}</span>
                        <b>{p.unidades} uds.</b>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
            <div className="ads-report-stack">
              {data?.canEdit && data.automatic ? (
                <ClientFigures
                  key={`${slug}:${month}:${raw.extra?.cliente?.at ?? ""}`}
                  raw={raw}
                  hasWeb={hasWeb}
                  onSave={save}
                />
              ) : (
                <section className="ads-panel">
                  <h3>Datos del cliente</h3>
                  <p>Las cifras son gestionadas por dirección.</p>
                </section>
              )}
              <section className="ads-panel">
                <h3>Fuentes del reporte</h3>
                <ul className="ads-report-sources">
                  {hasWeb && (
                    <li>
                      <ShoppingBag size={15} /> Shopify: todos los pedidos
                      pagados del mes; sin cancelados ni pruebas.
                    </li>
                  )}
                  <li>
                    <BarChart3 size={15} /> Meta:{" "}
                    {slug === "mil-ideas"
                      ? "campañas con nombre Mil Ideas en TEAM LITTLE JOE"
                      : slug === "little-joe"
                        ? "campañas TypHouse; excluye Mil Ideas"
                        : "campañas de la marca"}
                    .
                  </li>
                  <li>
                    <FileText size={15} /> Cliente: ventas directas y totales de
                    otros canales.
                  </li>
                </ul>
                <small>
                  Última lectura: {stamp(raw.extra?.actualizadoAt)}
                  <br />
                  Cliente: {stamp(raw.extra?.cliente?.at)}
                </small>
              </section>
            </div>
          </div>
          <details className="ads-panel ads-report-history">
            <summary>Historial mensual</summary>
            <div>
              <table>
                <thead>
                  <tr>
                    <th>Mes</th>
                    <th>Venta directa</th>
                    {hasWeb && <th>Shopify</th>}
                    <th>Pedidos directos</th>
                    <th>Inversión Meta</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.report?.meses
                    .slice()
                    .reverse()
                    .map((raw) => {
                      const h = computeDirecto(raw);
                      return (
                        <tr key={h.mes}>
                          <th>
                            <button onClick={() => setMonth(h.mes)}>
                              {labelMes(h.mes)}
                            </button>
                          </th>
                          <td>{money(h.solesTotales)}</td>
                          {hasWeb && <td>{money(h.solesWeb)}</td>}
                          <td>{num(h.pedidosTotales)}</td>
                          <td>{money(h.gastoAdsUsd, "USD")}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </details>
          <ReportePdf
            nombre={name}
            m={m}
            prev={prev ?? null}
            meses={(data?.report?.meses ?? []).map(computeDirecto)}
          />
        </>
      )}
    </section>
  );
}
function Kpi({
  icon,
  title,
  value,
  detail,
  previous,
  current,
}: {
  icon: React.ReactNode;
  title: string;
  value: string;
  detail: string;
  previous?: number | null;
  current?: number | null;
}) {
  return (
    <div className="ads-report-kpi">
      <span>
        {icon}
        {title}
      </span>
      <strong>{value}</strong>
      <small>{detail}</small>
      {previous != null && previous > 0 && current != null && (
        <em>
          {current >= previous ? "+" : ""}
          {((current / previous - 1) * 100).toFixed(1)}% frente al mes anterior
        </em>
      )}
    </div>
  );
}
function ClientFigures({
  raw,
  hasWeb,
  onSave,
}: {
  raw: MesRaw;
  hasWeb: boolean;
  onSave: (v: ClientSales) => Promise<boolean>;
}) {
  const original = reportedSales(raw),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaved(false);
    setError("");
    const f = new FormData(e.currentTarget);
    const read = (key: string, required = false) => {
      const soles = String(f.get(key + "-soles") || "").trim(),
        p = String(f.get(key + "-pedidos") || "").trim();
      if (!soles && !p && !required) return null;
      if (!soles)
        throw Error("Completa el monto del grupo que deseas registrar.");
      return { soles: Number(soles), pedidos: p ? Number(p) : null };
    };
    try {
      const v = {
        direct: read("direct", true)!,
        marketplaces: read("marketplaces"),
        total: read("total"),
      };
      setBusy(true);
      setSaved(await onSave(v));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="ads-panel ads-report-form" onSubmit={submit}>
      <span className="ads-report-eyebrow">SOLO COMPLETAS ESTO</span>
      <h3>Cifras que envía el cliente</h3>
      <p>
        {hasWeb ? "Ingresa los totales tal como los manda. Shopify y Meta se consultan automáticamente; WhatsApp se calcula por diferencia." : "Ingresa las ventas y pedidos que informa el cliente. La inversión y las conversaciones se consultan en Meta."}
      </p>
      {(
        [
          { key: "direct", label: "Venta directa / Ads", required: true },
          {
            key: "marketplaces",
            label: "Con Falabella, ML y Rappi",
            required: false,
          },
          { key: "total", label: "Total · todos los canales", required: false },
        ] as const
      ).map((r) => (
        <fieldset key={r.key}>
          <legend>{r.label}</legend>
          <div>
            <label>
              Ventas (S/)
              <input
                aria-label={`${r.label} ventas en soles`}
                name={`${r.key}-soles`}
                type="number"
                step="0.01"
                min="0"
                required={r.required}
                defaultValue={original?.[r.key]?.soles ?? ""}
                placeholder="0.00"
              />
            </label>
            <label>
              Pedidos
              <input
                aria-label={`${r.label} pedidos`}
                name={`${r.key}-pedidos`}
                type="number"
                step="1"
                min="0"
                defaultValue={original?.[r.key]?.pedidos ?? ""}
                placeholder="Opcional"
              />
            </label>
          </div>
        </fieldset>
      ))}
      <p className="ads-report-note">
        {hasWeb ? "La venta directa incluye Shopify. " : ""}Los otros dos niveles son acumulados y opcionales.
      </p>
      {error && <p role="alert">{error}</p>}
      <button className="ads-primary" disabled={busy}>
        {busy ? (
          <RefreshCw size={16} className="ads-spin" />
        ) : (
          <Check size={16} />
        )}{" "}
        {busy ? "Guardando…" : "Guardar datos del cliente"}
      </button>
      {saved && <p role="status">Guardado.</p>}
    </form>
  );
}
