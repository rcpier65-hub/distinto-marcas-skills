'use client';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { CalendarDays, FileCheck2, ShieldCheck } from 'lucide-react';
import { PaymentDetailsPanel } from './PaymentDetails';
import { DocumentsPanel } from '@/app/finanzas/documents-panel';
import { rhDateLabel, type RHRequirement } from '@/lib/finanzas/rh-requirement-model';
import styles from './receipt-gate.module.css';

const noticeKey = (r: RHRequirement) => `rh-notice-v1:${r.memberId}:${r.due}:${r.deadline}`;
const subscribeSeen = (onChange: () => void) => {
  window.addEventListener('storage', onChange);
  return () => window.removeEventListener('storage', onChange);
};

export function ReceiptGate({ initial, children }: { initial: RHRequirement | null; children: React.ReactNode }) {
  const pathname = usePathname();
  const [requirement, setRequirement] = useState(initial);
  const [dismissed, setDismissed] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const pending = useRef(false);
  const key = requirement ? noticeKey(requirement) : '';
  const seen = useSyncExternalStore(subscribeSeen, () => {
    try { return key && sessionStorage.getItem(key) === 'seen' ? key : ''; } catch { return ''; }
  }, () => '');
  const enabled = !!initial;
  const refresh = useCallback(async (uploaded = false) => {
    if (pending.current) return;
    pending.current = true;
    setChecking(true);
    try {
      const r = await fetch('/api/finanzas/rh-requerimiento', { cache: 'no-store' });
      if (!r.ok) throw new Error();
      const next: RHRequirement | null = await r.json();
      setRequirement(next); setError('');
      if (uploaded && next && !next.blocked) {
        setDismissed(noticeKey(next));
        try { sessionStorage.setItem(noticeKey(next), 'seen'); } catch { /* session storage is optional */ }
      }
    } catch { setError('No pudimos verificar tu RH. Si ya lo subiste, pulsa “Comprobar RH”; no lo envíes otra vez.'); }
    finally { pending.current = false; setChecking(false); }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const update = () => { if (document.visibilityState === 'visible' && navigator.onLine) void refresh(); };
    const uploaded = () => { void refresh(true); };
    const timer = setInterval(update, 30000);
    window.addEventListener('focus', update); window.addEventListener('online', update);
    window.addEventListener('rh-updated', uploaded);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', update); window.removeEventListener('online', update);
      window.removeEventListener('rh-updated', uploaded);
      document.removeEventListener('visibilitychange', update);
    };
  }, [enabled, initial, refresh]);
  const exempt = pathname?.startsWith('/login') || pathname?.startsWith('/auth');
  const visible = !exempt && requirement && (requirement.blocked || (dismissed !== key && seen !== key));
  if (!visible) return <>{children}</>;
  const r = requirement;
  return <main className={styles.screen} aria-labelledby="rh-required-title">
    <div className={styles.panel}>
      <header className={styles.top}><span>DISTINTO · EQUIPO</span><form action="/api/auth/logout" method="post"><button>Cerrar sesión</button></form></header>
      <div className={styles.icon}><FileCheck2 size={32}/></div>
      <p className={styles.eyebrow}>Hola, {r.name}</p>
      <h1 id="rh-required-title">{r.blocked ? 'Sube tu RH para continuar' : 'Tu recibo, antes de tu pago'}</h1>
      <p className={styles.intro}>Es obligatorio enviar tu recibo por honorarios para gestionar el pago. Trabajamos de lunes a viernes: debe estar enviado el último día hábil anterior.</p>
      <div className={styles.dates}>
        <div><CalendarDays size={20}/><span>Tu fecha de pago<strong>{rhDateLabel(r.due)}</strong><small>{r.schedule}</small></span></div>
        <div><ShieldCheck size={20}/><span>Fecha límite para subir tu RH<strong>{rhDateLabel(r.deadline)}</strong><small>Obligatorio desde ese día · hora de Lima</small></span></div>
      </div>
      {r.blocked && <p className={styles.required} role="status">Sube el RH de este pago para continuar. El acceso se habilita al recibirlo, sin esperar la revisión.</p>}
      {r.overdueCount > 1 && <p>Tienes {r.overdueCount} RH pendientes de envío. Empezaremos por el más antiguo.</p>}
      {r.correction && <p className={styles.required}>Tu RH requiere corrección: {r.correction}</p>}
      <PaymentDetailsPanel/>
      <DocumentsPanel key={r.due} initial={[]} manager={false} month={r.due.slice(0, 7)} requirement={r} uploadOnly onChange={() => refresh(true)}/>
      {error && <p role="alert">{error}</p>}
      <footer className={styles.footer}>
        <button disabled={checking} onClick={() => void refresh()}>{checking ? 'Comprobando…' : 'Comprobar RH'}</button>
        {!r.blocked && <button className={styles.continue} onClick={() => {
          setDismissed(noticeKey(r));
          try { sessionStorage.setItem(noticeKey(r), 'seen'); } catch { /* optional */ }
        }}>Entendido, continuar</button>}
      </footer>
      <p className={styles.note}>Subirlo no marca el pago como realizado. Verás “Pagado” cuando administración registre el abono. Si el importe requiere un ajuste, comunícate con Pedro o Nayeli.</p>
    </div>
  </main>;
}
