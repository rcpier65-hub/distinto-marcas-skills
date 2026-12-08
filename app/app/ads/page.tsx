import { adsActor, brands, type AdsBrand } from "@/lib/ads/server";
import { AdsWorkspace } from "@/components/ads/workspace";
import { StrategyError } from "@/lib/estrategia/access";
export const dynamic = "force-dynamic";
export const metadata = { title: "Ads · Distinto" };
export default async function AdsPage({
  searchParams,
}: {
  searchParams: Promise<{ marca?: string; vista?: string; mes?: string }>;
}) {
  let items: AdsBrand[] = [],
    error = "";
  try {
    items = await brands(await adsActor());
  } catch (e) {
    if (e instanceof StrategyError) error = e.message;
    else throw e;
  }
  if (error)
    return (
      <div className="p-8">
        <h1 className="text-2xl font-semibold">Ads</h1>
        <p className="mt-3">{error}</p>
      </div>
    );
  const { marca, vista, mes } = await searchParams;
  return (
    <AdsWorkspace
      brands={items}
      initialTab={vista === "reporte" ? "reporte" : "resumen"}
      reportMonth={
        mes && /^20\d\d-(0[1-9]|1[0-2])$/.test(mes) ? mes : undefined
      }
      initialSlug={
        items.find((b) => b.slug === marca)?.slug || items[0]?.slug || ""
      }
    />
  );
}
