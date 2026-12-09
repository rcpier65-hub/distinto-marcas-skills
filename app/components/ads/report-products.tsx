"use client";
import { useState } from "react";
import { Package, BarChart3, Table2, Search } from "lucide-react";
import type { MesDirecto } from "@/lib/reportes/directo";
import { labelMes } from "@/lib/reportes/typhouse";
import { formatMetric } from "@/lib/reportes/analytics";
export function ReportProducts({ current: m, hasWeb }: { current: MesDirecto; hasWeb: boolean }) {
  const [sort, setSort] = useState<"unidades" | "soles">("unidades"), [view, setView] = useState("ranking"), [query, setQuery] = useState("");
  const complete = m.raw.extra?.productosShopify;
  const source = complete ?? m.topProductos;
  const all = source.filter(p => p.nombre.toLocaleLowerCase().includes(query.toLocaleLowerCase())).slice().sort((a,b) => b[sort] - a[sort] || a.nombre.localeCompare(b.nombre));
  const rows = view === "ranking" ? all.slice(0,10) : all;
  const max = Math.max(1, ...rows.map(p => p[sort]));
  return <section className="ads-panel ads-product-report" aria-label="Productos más vendidos de Shopify">
    <div className="ads-section-head"><div><h3><Package size={18} aria-hidden="true" /> Productos más vendidos</h3><p className="ads-report-note">{hasWeb ? `Shopify · ${labelMes(m.mes)}` : "Sin tienda Shopify conectada"}</p></div>
      {hasWeb && <div className="ads-report-view-switch" role="group" aria-label="Vista de productos">
        <button aria-pressed={view === "ranking"} onClick={() => setView("ranking")}><BarChart3 size={15} />Ranking</button><button aria-pressed={view === "table"} onClick={() => setView("table")}><Table2 size={15} />Tabla</button>
      </div>}
    </div>
    {!hasWeb ? <p className="ads-report-note">Esta marca no tiene Shopify conectado al reporte. Los productos de TypHouse se muestran únicamente al seleccionar TypHouse.</p> : <>
      <div className="ads-product-controls"><label><Search size={15} aria-hidden="true" /><input aria-label="Buscar producto vendido" placeholder="Buscar producto…" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <select aria-label="Orden de productos" value={sort} onChange={e => setSort(e.target.value as "unidades" | "soles")}><option value="unidades">Más unidades</option><option value="soles">Mayor importe bruto</option></select>
      </div>
      {!source.length ? <p className="ads-report-note">{complete ? "No hay productos en pedidos pagados para este mes." : "No hay detalle de productos guardado. Usa Actualizar para consultar Shopify; el historial antiguo puede requerir permiso de la tienda."}</p>
        : !rows.length ? <p className="ads-report-note">No hay productos que coincidan con la búsqueda.</p>
          : view === "ranking" ? <ol className="ads-product-ranking">{rows.map((p,i) => <li key={p.nombre}><span className="ads-product-rank">{i+1}</span><div><strong>{p.nombre}</strong><div className="ads-product-bar"><span style={{width:`${p[sort]/max*100}%`}} /></div></div><div className="ads-product-values"><b>{p.unidades} uds.</b><span>{formatMetric("sales",p.soles)}</span></div></li>)}</ol>
            : <div className="ads-history-table" tabIndex={0} role="region" aria-label="Tabla de productos vendidos"><table><thead><tr><th scope="col">Producto</th><th scope="col">Unidades</th><th scope="col">Importe bruto</th></tr></thead><tbody>{rows.map(p => <tr key={p.nombre}><th scope="row">{p.nombre}</th><td>{p.unidades}</td><td>{formatMetric("sales",p.soles)}</td></tr>)}</tbody></table></div>}
      <p className="ads-report-note">{complete ? `${rows.length} de ${all.length} productos${view === "ranking" ? " · top 10" : ""}. ` : "Ranking guardado de hasta 5 productos; Actualizar amplía el detalle. "}Unidades e importes originales de productos en pedidos pagados o parcialmente reembolsados; antes de descuentos y devoluciones. No incluye envío y no equivale al cobrado neto de la tienda.</p>
    </>}
  </section>;
}
