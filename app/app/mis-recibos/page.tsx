import { PaymentDetailsPanel } from '@/components/finance/PaymentDetails';
import { redirect } from "next/navigation";
import Link from "next/link";
import { financeMember, documents, memberPayments, generate } from "@/lib/finanzas/server";
import { today } from "@/lib/finanzas/model";
import { MemberReceipts } from "./member-receipts";
import styles from "../finanzas/finance.module.css";
import { receiptRequirement } from '@/lib/finanzas/rh-requirement';
export const dynamic = "force-dynamic";
export default async function Page() {
  const a = await financeMember();
  if (!a) redirect("/inicio");
  const month = today().slice(0, 7);
  await generate(month);
  const [docs, payments, requirement] = await Promise.all([
    documents({ ...a, manager: false }), memberPayments(a.id), receiptRequirement(a.id),
  ]);
  return <main className={styles.root}>
    <span className={styles.eyebrow}>MI ESPACIO · RH Y PAGOS</span>
    <h1>Mis recibos y pagos</h1>
    <p>Sube tu recibo por honorarios y revisa cuándo se registra tu pago. Solo tú, Pedro y Nayeli pueden ver esta información.</p>
    {a.manager && <Link href="/finanzas?seccion=rh">Administrar RH del equipo →</Link>}
    <PaymentDetailsPanel/>
    <MemberReceipts initial={{documents:docs,payments,requirement}} month={month}/>
  </main>;
}
