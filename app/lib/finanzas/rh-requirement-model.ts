import { occurrences, type Rule } from './model';

export type RHPolicy = Pick<Rule, 'frequency' | 'day' | 'starts' | 'ends'>;
export type RHRequirement = {
  memberId: string;
  name: string;
  schedule: string;
  today: string;
  blocked: boolean;
  overdueCount: number;
  due: string;
  deadline: string;
  gross: number;
  currency: string;
  chargeId: string | null;
  correction: string | null;
};

export function lastWorkdayBefore(due: string) {
  const d = new Date(due + 'T12:00:00Z');
  do { d.setUTCDate(d.getUTCDate() - 1); } while ([0, 6].includes(d.getUTCDay()));
  return d.toISOString().slice(0, 10);
}

// Dates are civil days in Lima. No client clock, timezone or stored dismissal
// can extend the deadline. Workdays here are the team's Monday–Friday schedule.
export function pendingRHDates(policy: RHPolicy, today: string, covered: Set<string>) {
  const horizon = new Date(today + 'T12:00:00Z');
  horizon.setUTCDate(horizon.getUTCDate() + 45);
  const until = horizon.toISOString().slice(0, 7);
  let month = policy.starts.slice(0, 7);
  const missing: { due: string; deadline: string }[] = [];
  for (let count = 0; month <= until && count < 240; count++) {
    for (const due of occurrences(policy, month)) {
      if (!covered.has(due)) missing.push({ due, deadline: lastWorkdayBefore(due) });
    }
    const [y, m] = month.split('-').map(Number);
    month = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
  }
  return missing.sort((a, b) => a.due.localeCompare(b.due));
}

export function rhDateLabel(day: string) {
  return new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(day + 'T12:00:00Z'));
}
