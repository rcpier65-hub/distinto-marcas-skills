import type { Ad, Snapshot } from "./model";

export type Delivery = {
  accountId: string;
  at: string;
  ads: {
    id: string;
    status: string;
    configuredStatus: string | null;
    learningStatus: string | null;
    campaignId: string;
    campaignStatus: string | null;
  }[];
};
type Row = Record<string, unknown>;
export function deliveryFields(row: Row) {
  const set = row.adset as Row | undefined;
  const learning = set?.learning_stage_info as Row | undefined;
  return {
    status: String(row.effective_status || "UNKNOWN"),
    configuredStatus: typeof row.status === "string" ? row.status : null,
    // Missing status is unknown, never interpreted as having finished learning.
    learningStatus:
      typeof learning?.status === "string" ? learning.status : null,
  };
}
export function pausedAd(ad: Pick<Ad, "status">) {
  return [
    "PAUSED",
    "ADSET_PAUSED",
    "CAMPAIGN_PAUSED",
    "ARCHIVED",
    "DELETED",
  ].includes(ad.status);
}
export function deliveryLabel(ad: Pick<Ad, "status">) {
  return (
    (
      {
        ACTIVE: "Activo",
        PAUSED: "Apagado",
        ADSET_PAUSED: "Conjunto apagado",
        CAMPAIGN_PAUSED: "Campaña apagada",
        ARCHIVED: "Archivado",
        DELETED: "Eliminado",
        DISAPPROVED: "Rechazado",
        PENDING_REVIEW: "En revisión",
        IN_PROCESS: "Procesando",
        WITH_ISSUES: "Con incidencias",
        PENDING_BILLING_INFO: "Revisar facturación",
        UNKNOWN: "Estado sin confirmar",
      } as Record<string, string>
    )[ad.status] || "Estado: " + ad.status
  );
}
export function learningLabel(status: string | null | undefined) {
  return (
    (
      {
        LEARNING: "En aprendizaje",
        SUCCESS: "Aprendizaje completado",
        FAIL: "Aprendizaje limitado",
      } as Record<string, string>
    )[status || ""] || "Aprendizaje no informado"
  );
}
export function applyDelivery(
  snapshot: Snapshot,
  delivery: Delivery,
): Snapshot {
  if (
    snapshot.accountId !== delivery.accountId ||
    (snapshot.deliveryAt && snapshot.deliveryAt > delivery.at)
  )
    return snapshot;
  const byId = new Map(delivery.ads.map((a) => [a.id, a]));
  const campaignStates = new Map(
    delivery.ads
      .filter((a) => a.campaignStatus)
      .map((a) => [a.campaignId, a.campaignStatus!]),
  );
  return {
    ...snapshot,
    deliveryAt: delivery.at,
    ads: snapshot.ads.map((ad) => {
      const d = byId.get(ad.id);
      // An omitted ad is not assumed active or paused; retain metrics, mark status unknown.
      return {
        ...ad,
        status: d?.status || "UNKNOWN",
        configuredStatus: d?.configuredStatus ?? null,
        learningStatus: d?.learningStatus ?? null,
      };
    }),
    campaigns: snapshot.campaigns?.map((c) => ({
      ...c,
      status: campaignStates.get(c.id) || c.status,
    })),
  };
}
