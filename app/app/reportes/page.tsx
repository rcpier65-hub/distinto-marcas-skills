// Internal reports now use the authenticated, brand-scoped Ads workspace. No extra PIN.
import { redirect } from "next/navigation";
import { adsActor } from "@/lib/ads/server";
export const dynamic = "force-dynamic";
export default async function ReportesPage({
  searchParams,
}: {
  searchParams: Promise<{ marca?: string; mes?: string }>;
}) {
  await adsActor();
  const q = await searchParams;
  redirect(
    "/ads?" +
      new URLSearchParams({
        vista: "reporte",
        marca: q.marca || "little-joe",
        ...(q.mes ? { mes: q.mes } : {}),
      }),
  );
}
