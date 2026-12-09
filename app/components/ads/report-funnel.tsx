import { Funnel, MessageCircle, ShoppingBag } from "lucide-react";
import type { MesDirecto } from "@/lib/reportes/directo";
import { num, pct, soles } from "@/components/reportes/calculos";

// Consume exactamente el cálculo del reporte anterior, sin sumar los totales
// acumulados de marketplaces ni atribuir todos los pedidos de Shopify a Meta.
export function ReportFunnel({ current: m, previous: prev, hasWeb }: {
  current: MesDirecto;
  previous: MesDirecto | null;
  hasWeb: boolean;
}) {
  const metaReady = m.fuenteMeta !== "pendiente";
  const conversion = metaReady ? m.conversionWhatsApp : null;
  const stages = [
    {
      key: "messages", label: "Conversaciones WhatsApp", icon: MessageCircle,
      value: metaReady ? m.leads : null,
      previous: prev?.fuenteMeta !== "pendiente" ? prev?.leads : null,
      detail: metaReady ? "Desde anuncios · Meta" : "Pendiente de Meta",
    },
    ...(hasWeb ? [{
      key: "web", label: "Pedidos web · Shopify", icon: ShoppingBag,
      value: m.pedidosWeb, previous: prev?.pedidosWeb,
      detail: `${soles(m.solesWeb, 2)} · pagados`,
    }] : []),
    {
      key: "whatsapp", label: "Pedidos WhatsApp", icon: MessageCircle,
      value: m.pedidosWhatsApp, previous: prev?.pedidosWhatsApp,
      detail: m.pedidosWhatsApp == null ? "Faltan las cifras del cliente" : soles(m.solesWhatsApp, 2),
    },
  ];
  return (
    <section className="ads-panel ads-report-funnel" aria-label="Embudo de ventas">
      <div className="ads-section-head">
        <h3><Funnel size={18} aria-hidden="true" /> Embudo de ventas</h3>
        <span className="ads-badge">{hasWeb ? "Meta + Shopify" : "Meta + WhatsApp"}</span>
      </div>
      <div className="ads-report-funnel-layout">
        <ul className="ads-report-funnel-stages">
          {stages.map(({ key, label, icon: Icon, value, previous, detail }) => (
            <li key={key} className={`ads-report-funnel-stage ads-report-funnel-${key}`}>
              <span><Icon size={14} aria-hidden="true" />{label}</span>
              <strong>{num(value)}</strong>
              <small>{detail}</small>
              {value != null && previous != null && previous > 0 && (
                <small className="ads-report-funnel-change">
                  {value >= previous ? "+" : ""}{((value / previous - 1) * 100).toFixed(1)}% vs. mes anterior
                </small>
              )}
            </li>
          ))}
        </ul>
        <div className="ads-report-funnel-result">
          <div className="ads-report-funnel-total">
            <span>Pedidos directos</span>
            <strong>{num(m.pedidosTotales)}</strong>
            <b>{soles(m.solesTotales, 2)}</b>
            <small>{hasWeb ? "Shopify + WhatsApp" : "Reportados por el cliente"}</small>
          </div>
          <div className="ads-report-funnel-conversion">
            <span>Conversión WhatsApp</span>
            <strong>{pct(conversion, 1)}</strong>
            <small>{conversion != null
              ? `${num(m.pedidosWhatsApp)} pedidos ÷ ${num(m.leads)} conversaciones`
              : !metaReady ? "Pendiente de Meta"
                : m.pedidosWhatsApp == null ? "Faltan las cifras del cliente"
                  : "Sin conversaciones en el periodo"}</small>
          </div>
        </div>
      </div>
      <p className="ads-report-note ads-report-funnel-note">
        {hasWeb ? "Web y WhatsApp son canales independientes. " : ""}
        La conversión compara los pedidos de WhatsApp con las conversaciones de anuncios del mes; no confirma la atribución de cada venta.
      </p>
      <details className="ads-report-funnel-help">
        <summary>Cómo se calcula</summary>
        <p className="ads-report-note">
          {hasWeb
            ? `Pedidos WhatsApp = ${num(m.pedidosTotales)} pedidos directos − ${num(m.pedidosWeb)} pedidos pagados en Shopify. `
            : "Los pedidos de WhatsApp corresponden a los pedidos directos informados por el cliente. "}
          Los totales con marketplaces y otros canales no se suman al embudo.
          Las variaciones comparan con el mes anterior cuando hay datos. Las franjas representan canales, no una escala proporcional.
        </p>
      </details>
    </section>
  );
}
