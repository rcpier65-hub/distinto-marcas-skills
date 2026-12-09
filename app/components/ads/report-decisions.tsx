import type { MesDirecto } from "@/lib/reportes/directo";
import { REPORT_METRICS, metricValue, formatMetric, type ReportMetric } from "@/lib/reportes/analytics";
import { Gauge } from "lucide-react";
export function ReportDecisions({ current: m, previous, currentMonth }: { current: MesDirecto; previous: MesDirecto | null; currentMonth: string }) {
  const keys: ReportMetric[] = ["roas", "cac", "cpa", "ticket", "conversion", "cpm", "messages", "marketing"];
  return <section className="ads-panel ads-report-decisions" aria-label="Indicadores para decidir">
    <div className="ads-section-head"><h3><Gauge size={18} aria-hidden="true" /> Indicadores para decidir</h3><span className="ads-badge">{m.mes === currentMonth ? "Mes en curso" : "Mes seleccionado"}</span></div>
    <div className="ads-decision-grid">{keys.map(k => {
      const value = metricValue(m, k), prev = metricValue(previous, k);
      const delta = value != null && prev != null && prev > 0 && m.mes < currentMonth ? (value / prev - 1) * 100 : null;
      return <div key={k}><span>{REPORT_METRICS[k].label}</span><strong>{formatMetric(k, value)}</strong><small>{delta != null ? `${delta >= 0 ? "+" : ""}${delta.toFixed(1)}% vs. mes anterior` : value == null ? "Faltan datos para calcular" : ""}</small></div>;
    })}</div>
    <details className="ads-report-metric-help"><summary>Cómo leer ROAS, CAC y los demás indicadores</summary>
      <p>La gestión mensual usada por el reporte es {formatMetric("marketing", m.gestionSoles)} con IGV. ROAS comercial no equivale al ROAS atribuido por Meta; CAC estimado conserva el cálculo por pedido del reporte anterior.</p>
      <dl>{keys.map(k => <div key={k}><dt>{REPORT_METRICS[k].label}</dt><dd>{REPORT_METRICS[k].help}</dd></div>)}</dl>
    </details>
  </section>;
}
