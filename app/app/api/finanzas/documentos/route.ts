import { createHash } from "node:crypto";
import { z } from "zod";
import { actor, documents, memberPayments, failure, FinanceError } from "@/lib/finanzas/server";
import { strategyDB, transaction } from "@/lib/estrategia/db";
import { money, currency, monthSchema } from "@/lib/finanzas/model";
import { receiptRequirement } from '@/lib/finanzas/rh-requirement';
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    const a = await actor(req, true);
    const params = new URL(req.url).searchParams;
    if (params.has('payment')) {
      if (!a.manager) throw new FinanceError('Sin acceso', 403);
      const id = z.string().uuid().parse(params.get('payment'));
      const charge = (await strategyDB().query("SELECT member_id FROM finance_charges WHERE id=$1 AND kind='expense' AND member_id IS NOT NULL AND state<>'void'", [id])).rows[0];
      if (!charge) throw new FinanceError('Pago del equipo no encontrado', 404);
      return Response.json(await documents({id: charge.member_id, manager: false}, id), {headers: {'Cache-Control': 'private, no-store'}});
    }
    const member = params.get('mine') === '1' || params.get('summary') === '1' ? {...a,manager:false} : a;
    const docs = await documents(member);
    return Response.json(params.get('summary') === '1'
      ? {documents: docs, payments: await memberPayments(a.id), requirement: await receiptRequirement(a.id)}
      : docs, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  try {
    const a = await actor(req, true);
    if (Number(req.headers.get("content-length")) > 8500000)
      throw new FinanceError("Máximo 8 MB por archivo", 413);
    const f = await req.formData(),
      file = f.get("file");
    if (!(file instanceof File) || !file.size || file.size > 8388608)
      throw new FinanceError("Adjunta un PDF o una imagen de hasta 8 MB");
    const kind = z.enum(["rh", "expense"]).parse(f.get("kind"));
    if (kind === "expense" && !a.manager)
      throw new FinanceError("Sin acceso", 403);
    const number = z
        .string()
        .trim()
        .min(1)
        .max(100)
        .parse(f.get("number"))
        .toUpperCase(),
      period = monthSchema.parse(f.get("period"));
    const gross = money.parse(Number(f.get("gross"))),
      withholding = z
        .number()
        .int()
        .min(0)
        .max(gross)
        .parse(Number(f.get("withholding") || 0)),
      cur = currency.parse(f.get("currency"));
    const bytes = Buffer.from(await file.arrayBuffer());
    const mime =
      bytes.subarray(0, 5).toString() === "%PDF-"
        ? "application/pdf"
        : bytes
              .subarray(0, 8)
              .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          ? "image/png"
          : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
            ? "image/jpeg"
            : bytes.subarray(0, 4).toString() === "RIFF" &&
                bytes.subarray(8, 12).toString() === "WEBP"
              ? "image/webp"
              : null;
    if (!mime)
      throw new FinanceError("Formato no admitido. Usa PDF, JPG, PNG o WebP.");
    let chargeId = f.get("charge_id")
      ? z.string().uuid().parse(f.get("charge_id"))
      : null;
    const forPayment = f.get('for_charge_id') ? z.string().uuid().parse(f.get('for_charge_id')) : null;
    if (forPayment && (!a.manager || kind !== 'rh')) throw new FinanceError('Solo Finanzas puede adjuntar el RH de un integrante', 403);
    if (forPayment && ((chargeId && chargeId !== forPayment) || f.get('payroll_due')))
      throw new FinanceError('Selecciona un único pago para este RH');
    const hash = createHash("sha256").update(bytes).digest("hex");
    const r = await transaction(async (db) => {
      let payrollDue: string | null = null;
      let memberId = a.id;
      if (forPayment) {
        // Resolve the owner from the selected obligation, never from a client-supplied member ID.
        const target = (await db.query("SELECT member_id FROM finance_charges WHERE id=$1 AND kind='expense' AND member_id IS NOT NULL AND state<>'void'", [forPayment])).rows[0];
        if (!target) throw new FinanceError('Pago del equipo no encontrado', 404);
        memberId = target.member_id;
        chargeId = forPayment;
        await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", ['rh-upload:' + memberId]);
      } else if (kind === 'rh') {
        await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", ['rh-upload:' + a.id]);
        const requirement = await receiptRequirement(a.id, db);
        const requestedDue = f.get('payroll_due');
        if (requestedDue) {
          if (!requirement || requestedDue !== requirement.due)
            throw new FinanceError('Actualiza el aviso: este RH ya fue recibido o corresponde a otra fecha.', 409);
          if (period !== requirement.due.slice(0, 7) || gross !== requirement.gross || cur !== requirement.currency)
            throw new FinanceError('El periodo, importe bruto y moneda deben coincidir con el pago indicado. Si el monto cambió, pide a administración que actualice el pago.');
          if (chargeId && chargeId !== requirement.chargeId)
            throw new FinanceError('Selecciona el pago indicado en el aviso.', 400);
          payrollDue = requirement.due;
          chargeId = requirement.chargeId;
        } else if (requirement && period === requirement.due.slice(0, 7) && gross === requirement.gross && cur === requirement.currency && (!chargeId || chargeId === requirement.chargeId)) {
          payrollDue = requirement.due;
          chargeId = requirement.chargeId;
        }
      }
      if (chargeId) {
        const linked = (await db.query("SELECT * FROM finance_charges WHERE id=$1 FOR UPDATE", [chargeId])).rows[0];
        if (!linked || linked.state === 'void' || linked.currency !== cur || (kind === 'rh' && (linked.member_id !== memberId || linked.kind !== 'expense' || linked.base + linked.tax !== gross)))
          throw new FinanceError("El RH debe corresponder al integrante, moneda e importe bruto del pago", 403);
        if (kind === 'rh' && (await db.query("SELECT id FROM finance_documents WHERE charge_id=$1 AND kind='rh' AND status<>'rejected'", [chargeId])).rowCount)
          throw new FinanceError("Este pago ya tiene un RH. Revisa tu historial antes de repetirlo", 409);
      }
      const inserted = await db.query(
      `INSERT INTO finance_documents(member_id,kind,number,period,gross,withholding,currency,filename,mime,bytes,hash,charge_id,payroll_due) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [
        memberId,
        kind,
        number,
        period + "-01",
        gross,
        withholding,
        cur,
        file.name.slice(0, 150),
        mime,
        bytes,
        hash,
        chargeId,
        payrollDue,
      ],
      );
      if (forPayment) await db.query("INSERT INTO finance_audit(member_id,action,record_id,detail) VALUES($1,'uploadReceiptForMember',$2,$3)", [a.id, inserted.rows[0].id, JSON.stringify({targetMemberId: memberId, chargeId})]);
      return inserted;
    });
    return Response.json(
      { ok: true, id: r.rows[0].id },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return failure(e);
  }
}
