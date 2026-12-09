"use client";
import { useState } from "react";
import { BarChart3, ChartLine, Table2, History } from "lucide-react";
import { labelMes, type MesRaw } from "@/lib/reportes/typhouse";
import { REPORT_METRICS, metricValue, formatMetric, historyMonths, monthlyChange, type ReportMetric } from "@/lib/reportes/analytics";

const groups: Record<string, ReportMetric[]> = {
  results: ["sales", "orders", "spend", "roas", "cac", "conversion"],
  efficiency: ["roas", "cac", "cpa", "ticket", "messages", "cpm", "marketing"],
  channels: ["sales", "web", "webOrders", "whatsapp", "whatsappOrders", "spendUsd"],
};
export function ReportHistory({ months, currentMonth, selectedMonth, hasWeb, name, onMonth }: {
  months: MesRaw[]; currentMonth: string; selectedMonth: string; hasWeb: boolean; name: string; onMonth: (month: string) => void;
}) {
  const [mode, setMode] = useState("bars"), [metric, setMetric] = useState<ReportMetric>("sales"),
    [range, setRange] = useState(12), [includeCurrent, setIncludeCurrent] = useState(true),
    [hover, setHover] = useState<string | null>(null), [group, setGroup] = useState("results");
  const rows = historyMonths(months, currentMonth, range, includeCurrent);
  const available = (k: ReportMetric) => hasWeb || !["web", "webOrders"].includes(k);
  const keys = (Object.keys(REPORT_METRICS) as ReportMetric[]).filter(available);
  const focus = rows.find(r => r.month === hover) ?? rows.find(r => r.month === selectedMonth) ?? rows[rows.length - 1];
  const index = rows.findIndex(r => r.month === focus?.month);
  const delta = monthlyChange(focus, rows[index - 1], metric, hasWeb);
  const values = rows.map(r => metricValue(r.data, metric, hasWeb));
  const max = Math.max(1, ...values.map(n => n ?? 0));
  const x = (i: number) => (i + .5) / rows.length * 1000, y = (v: number) => 190 - v / max * 170;
  const line = values.map((v, i) => {
    if (v == null) return "";
    return `${i === 0 || values[i - 1] == null ? "M" : "L"}${x(i)},${y(v)}`;
  }).join(" ");
  const help = !hasWeb && metric === "sales" ? "Ventas directas informadas por el cliente para esta marca." : !hasWeb && metric === "whatsapp" ? "Ventas directas informadas por el cliente, registradas como canal WhatsApp." : !hasWeb && metric === "whatsappOrders" ? "Pedidos directos informados por el cliente, registrados como canal WhatsApp." : REPORT_METRICS[metric].help;
  const columns = (group === "all" ? keys : groups[group]).filter(available);
  return <section className="ads-panel ads-monthly-history" aria-label="Historial mensual general">
    <div className="ads-section-head">
      <div><h3><History size={18} aria-hidden="true" /> Historial mensual general</h3><p className="ads-report-note">{name} · todas las campañas de la marca y sus resultados comerciales</p></div>
      <div className="ads-report-view-switch" role="group" aria-label="Vista del historial">
        {[["bars", "Barras", BarChart3], ["lines", "Líneas", ChartLine], ["table", "Tabla", Table2]].map(([id, text, Icon]) =>
          <button key={id as string} aria-pressed={mode === id} onClick={() => setMode(id as string)}>{typeof Icon !== "string" && <Icon size={16} aria-hidden="true" />}{text as string}</button>)}
      </div>
    </div>
    <div className="ads-history-controls">
      {mode === "table" ? <label>Columnas<select aria-label="Columnas del historial" value={group} onChange={e => setGroup(e.target.value)}><option value="results">Resultados</option><option value="efficiency">Eficiencia</option><option value="channels">Canales</option><option value="all">Todas las métricas</option></select></label>
        : <label>Métrica<select aria-label="Métrica del historial" value={metric} onChange={e => setMetric(e.target.value as ReportMetric)}>{keys.map(k => <option key={k} value={k}>{REPORT_METRICS[k].label}</option>)}</select></label>}
      <label>Periodo<select aria-label="Periodo del historial" value={range} onChange={e => setRange(Number(e.target.value))}><option value={6}>Últimos 6 meses</option><option value={12}>Últimos 12 meses</option><option value={0}>Todo el historial</option></select></label>
      <label className="ads-history-current"><input type="checkbox" checked={includeCurrent} onChange={e => setIncludeCurrent(e.target.checked)} /> Incluir mes en curso</label>
    </div>
    {!rows.length ? <p className="ads-report-note">No hay meses registrados en este periodo.</p> : mode === "table" ?
      <div className="ads-history-table" tabIndex={0} role="region" aria-label="Tabla mensual, desliza para ver todas las métricas"><table>
        <thead><tr><th scope="col">Mes</th>{columns.map(k => <th scope="col" key={k} title={REPORT_METRICS[k].help}>{REPORT_METRICS[k].label}</th>)}</tr></thead>
        <tbody>{rows.slice().reverse().map(r => <tr key={r.month} data-selected={selectedMonth === r.month}>
          <th scope="row"><button disabled={!r.data} onClick={() => onMonth(r.month)}>{labelMes(r.month)}</button>{r.partial && <small>En curso</small>}{!r.data && <small>Sin registro</small>}</th>
          {columns.map(k => <td key={k}>{formatMetric(k, metricValue(r.data, k, hasWeb))}</td>)}
        </tr>)}</tbody>
      </table></div> : <>
        <div className="ads-history-readout" role="status" aria-live="polite">
          <span>{focus && labelMes(focus.month)}</span><strong>{formatMetric(metric, metricValue(focus?.data ?? null, metric, hasWeb))}</strong><span>{REPORT_METRICS[metric].label}</span>
          {focus?.partial ? <b className="ads-badge">Mes en curso · parcial</b> : delta != null && <b>{delta >= 0 ? "+" : ""}{delta.toFixed(1)}% vs. mes anterior</b>}
          {focus?.data && <button className="ads-history-open" onClick={() => onMonth(focus.month)}>Ver este mes ↗</button>}
        </div>
        <div className="ads-history-chart-scroll">
          <div className="ads-history-chart" style={{ minWidth: Math.max(300, rows.length * 62) }}>
            <div className="ads-history-y">{formatMetric(metric, max)}</div>
            <svg viewBox="0 0 1000 210" preserveAspectRatio="none" aria-hidden="true">
              {[20, 105, 190].map(n => <line key={n} x1={0} x2={1000} y1={n} y2={n} stroke="#ded4ec" strokeDasharray="4 5" />)}
              {mode === "bars" ? values.map((v, i) => v != null && <rect key={rows[i].month} x={x(i) - Math.min(24, 300 / rows.length)} y={y(v)} width={Math.min(48, 600 / rows.length)} height={v === 0 ? 2 : 190 - y(v)} rx={5} fill={rows[i].month === focus?.month ? "#7040c4" : "#ab82ee"} opacity={rows[i].partial ? .55 : 1} />)
                : <><path d={line} fill="none" stroke="#8d56db" strokeWidth={3} vectorEffect="non-scaling-stroke" />{values.map((v, i) => v != null && <circle key={rows[i].month} cx={x(i)} cy={y(v)} r={5} fill={rows[i].partial ? "#d9c3f8" : "#8d56db"} stroke="white" strokeWidth={2} vectorEffect="non-scaling-stroke" />)}</>}
            </svg>
            <div className="ads-history-hits" onMouseLeave={() => setHover(null)}>{rows.map((r, i) => <button key={r.month} aria-label={`${labelMes(r.month)}: ${formatMetric(metric, values[i])} ${REPORT_METRICS[metric].label}${r.partial ? ", mes en curso" : ""}`} aria-pressed={focus?.month === r.month} onMouseEnter={() => setHover(r.month)} onFocus={() => setHover(r.month)} onClick={() => { setHover(r.month); if (r.data) onMonth(r.month); }}>
              {values[i] == null && <em>—</em>}<span>{labelMes(r.month).slice(0, 3)} {r.month.slice(2, 4)}{r.partial ? "*" : ""}</span>
            </button>)}</div>
          </div>
        </div>
        <p className="ads-report-note">{help} Pasa el mouse o toca un mes para ver su valor.</p>
      </>}
    <p className="ads-report-note">Los meses sin información se muestran con —. El mes en curso es parcial; no se compara con un mes cerrado. Los datos históricos conservan la fuente del reporte anterior.</p>
  </section>;
}
