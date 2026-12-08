import { adsActor, brands, type AdsBrand } from "@/lib/ads/server";
import { AdsWorkspace } from "@/components/ads/workspace";
import { StrategyError } from "@/lib/estrategia/access";
export const dynamic = "force-dynamic";
export const metadata = { title: "Ads · Distinto" };
export default async function AdsPage({
  searchParams,
}: {
  searchParams: Promise<{ marca?: string }>;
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
  const { marca } = await searchParams;
  return (
    <AdsWorkspace
      brands={items}
      initialSlug={
        items.find((b) => b.slug === marca)?.slug || items[0]?.slug || ""
      }
    />
  );
}
