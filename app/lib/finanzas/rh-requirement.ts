import 'server-only';
import type { PoolClient } from 'pg';
import { strategyDB } from '@/lib/estrategia/db';
import { today } from './model';
import { pendingRHDates, type RHRequirement } from './rh-requirement-model';

export async function receiptRequirement(memberId: string, client?: PoolClient): Promise<RHRequirement | null> {
  const db = client ?? strategyDB();
  const { rows } = await db.query(`SELECT t.nombre,p.starts::text,r.id AS rule_id,r.frequency,r.day,r.ends::text,r.base+r.tax AS gross,r.currency
    FROM finance_rh_policies p JOIN team_members t ON t.id=p.member_id
    JOIN finance_rules r ON r.id=p.rule_id AND r.member_id=p.member_id
    WHERE p.member_id=$1 AND p.active AND t.activo AND r.active AND r.kind='expense'`, [memberId]);
  const policy = rows[0];
  if (!policy) return null;
  const day = today();
  const docs = (await db.query(`SELECT d.status,d.review_note,d.payroll_due::text,
    CASE WHEN c.rule_id=$2 AND c.state<>'void' AND c.member_id=d.member_id AND c.currency=d.currency AND c.base+c.tax=d.gross THEN c.due::text END AS linked_due
    FROM finance_documents d LEFT JOIN finance_charges c ON c.id=d.charge_id
    WHERE d.member_id=$1 AND d.kind='rh' ORDER BY d.created_at DESC`, [memberId, policy.rule_id])).rows;
  const covered = new Set<string>(docs.filter(d => d.status !== 'rejected').map(d => d.payroll_due ?? d.linked_due).filter(Boolean));
  const pending = pendingRHDates(policy, day, covered);
  if (!pending.length) return null;
  const current = pending[0];
  const charge = (await db.query("SELECT id FROM finance_charges WHERE rule_id=$1 AND member_id=$2 AND due=$3 AND state<>'void'", [policy.rule_id, memberId, current.due])).rows[0];
  const rejected = docs.find(d => d.status === 'rejected' && (d.payroll_due ?? d.linked_due) === current.due);
  return {
    memberId, name: policy.nombre, today: day,
    schedule: policy.frequency === 'weekly' ? 'Cada sábado' : `El ${String(policy.day).padStart(2, '0')} de cada mes`,
    blocked: current.deadline <= day,
    overdueCount: pending.filter(d => d.deadline <= day).length,
    due: current.due, deadline: current.deadline,
    gross: policy.gross, currency: policy.currency,
    chargeId: charge?.id ?? null, correction: rejected?.review_note || null,
  };
}
