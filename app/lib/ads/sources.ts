import "server-only";
import { brandBinding } from "@/lib/meta-mcp/server";
import { strategyDB } from "@/lib/estrategia/db";
import { StrategyError } from "@/lib/estrategia/access";
import { SHARED_TYPHOUSE_ACCOUNT } from "./brand-scope";

/** Brand-authorized reading sources. The existing identity/page connection is untouched. */
export async function adsSources(brandId: string) {
  const { rows } = await strategyDB().query(
    "SELECT slug FROM marcas WHERE id=$1 AND activa=true",
    [brandId],
  );
  if (!rows[0]) throw new StrategyError("Marca no encontrada", 404);
  const slug = String(rows[0].slug),
    binding = await brandBinding(brandId);
  const own = binding?.ad_account_id
    ? [
        {
          id: binding.ad_account_id,
          name: String(
            binding.display_data.adAccountName || binding.ad_account_id,
          ),
          shared: false,
        },
      ]
    : [];
  if (slug === "mil-ideas") {
    const { rows: shared } = await strategyDB().query(
      "SELECT b.ad_account_id FROM meta_brand_accounts b JOIN marcas m ON m.id=b.marca_id WHERE m.slug='little-joe' AND m.activa=true",
    );
    if (
      shared[0]?.ad_account_id === SHARED_TYPHOUSE_ACCOUNT &&
      own[0]?.id !== SHARED_TYPHOUSE_ACCOUNT
    )
      own.unshift({
        id: SHARED_TYPHOUSE_ACCOUNT,
        name: "Mil Ideas · campañas en TEAM LITTLE JOE",
        shared: true,
      });
  }
  return { slug, binding, sources: own };
}
export async function adsSource(brandId: string, source = "") {
  const data = await adsSources(brandId),
    selected = source
      ? data.sources.find((s) => s.id === source)
      : data.sources[0];
  if (source && !selected)
    throw new StrategyError("Cuenta fuera de esta marca", 403);
  return { ...data, selected };
}
