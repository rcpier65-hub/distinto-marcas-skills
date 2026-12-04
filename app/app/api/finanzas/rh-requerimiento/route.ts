import { actor, failure } from '@/lib/finanzas/server';
import { receiptRequirement } from '@/lib/finanzas/rh-requirement';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  try {
    const member = await actor(req, true);
    return Response.json(await receiptRequirement(member.id), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) { return failure(e); }
}
