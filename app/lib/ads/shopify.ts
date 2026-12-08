import "server-only";
import {
  shopifyAdsQuery,
  shopifyConfigurado,
} from "@/lib/integrations/shopify";
import { attributeOrders, type AttributedOrder } from "./commerce";
import type { Commerce, Snapshot } from "./model";
export async function attachCommerce(snapshot: Snapshot) {
  if (!shopifyConfigurado()) return;
  try {
    const first = snapshot.comparison?.range.since || snapshot.range.since;
    if (Date.now() - Date.parse(first) > 59 * 86400000) {
      const scopes = await shopifyAdsQuery(
        `{currentAppInstallation{accessScopes{handle}}}`,
        {},
      );
      if (
        !scopes.currentAppInstallation?.accessScopes?.some(
          (s: { handle: string }) => s.handle === "read_all_orders",
        )
      )
        throw Error("El acceso a pedidos históricos requiere read_all_orders");
    }
    const end = new Date(Date.parse(snapshot.range.until) + 86400000)
      .toISOString()
      .slice(0, 10);
    const search = `created_at:>=${first}T00:00:00-05:00 created_at:<${end}T00:00:00-05:00`;
    const orders: AttributedOrder[] = [];
    let cursor: string | null = null,
      currency = "";
    for (let page = 0; page < 40; page++) {
      const d = await shopifyAdsQuery(
        `query AdsOrders($search:String!,$cursor:String) {
        shop { currencyCode }
        orders(first:100,after:$cursor,query:$search,sortKey:CREATED_AT) {
          pageInfo {hasNextPage endCursor}
          nodes {createdAt cancelledAt test displayFinancialStatus
            netPaymentSet {shopMoney {amount currencyCode}}
            customerJourneySummary {ready lastVisit {utmParameters {campaign content}}}
          }
        }
      }`,
        { search, cursor },
      );
      if (!Array.isArray(d?.orders?.nodes) || !d.shop?.currencyCode)
        throw Error("Formato incompleto");
      currency = d.shop.currencyCode;
      orders.push(...d.orders.nodes);
      if (!d.orders.pageInfo.hasNextPage) {
        const ids = [
          ...new Set(
            [
              ...(snapshot.campaigns || []),
              ...(snapshot.comparison?.campaigns || []),
            ].map((c) => c.id),
          ),
        ];
        snapshot.commerce = attributeOrders(
          orders,
          snapshot.range,
          ids,
          snapshot.ads,
          currency,
        );
        if (snapshot.comparison)
          snapshot.comparison.commerce = attributeOrders(
            orders,
            snapshot.comparison.range,
            ids,
            snapshot.ads,
            currency,
          );
        return;
      }
      const next = d.orders.pageInfo.endCursor;
      if (!next || next === cursor) throw Error("Paginación incompleta");
      cursor = next;
    }
    throw Error("Consulta demasiado amplia");
  } catch {
    const error: Commerce = {
      state: "error",
      at: new Date().toISOString(),
      scope: "last_visit_utm",
      totals: { orders: 0, revenue: 0, currency: null },
      campaigns: {},
      ads: {},
      daily: [],
      error:
        "Shopify no entregó una lectura completa. Reintenta con un periodo más corto; Meta sigue disponible.",
    };
    snapshot.commerce = error;
    if (snapshot.comparison) snapshot.comparison.commerce = error;
  }
}
