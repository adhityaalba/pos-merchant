import { currentOwner } from "./owner-access";
import { demoPayments, branches } from "./simulation";
import {
  readReceipts,
  resolveSnapshot,
  reportDay,
  type Branch,
  type Payment,
} from "./receipts";
import { requireOwner } from "./access";
import { notFound } from "next/navigation";

export async function ownerReport(version?: string | string[]) {
  const demo = process.env.MERCHANT_MODE === "demo";
  const now =
    demo && process.env.MERCHANT_DEMO_NOW
      ? new Date(process.env.MERCHANT_DEMO_NOW)
      : new Date();
  const asOf = resolveSnapshot(version, now);
  if (!asOf) notFound();
  if (demo)
    return { showSetup: false, ...readReceipts(
      currentOwner().merchantId,
      branches,
      demoPayments(asOf),
      asOf,
    ) };
  const owner = await requireOwner();
  const {pool}=owner;
  const merchantId = owner.merchantId;
  const [locations, sales] = await Promise.all([
    pool.query<Branch>(
      'SELECT id,name,code,$1::text AS "merchantId" FROM branches ORDER BY slot',
      [merchantId],
    ),
    pool.query(
      `SELECT id,branch_id,total,paid_at FROM sales WHERE paid_at <= $1 AND
      paid_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Jakarta')`,
      [asOf, reportDay(asOf)],
    ),
  ]);
  const payments: Payment[] = sales.rows.map((s) => ({
    id: s.id,
    invoice: "POS-" + s.id,
    branchId: s.branch_id,
    merchantId,
    amount: Number(s.total),
    currency: "IDR",
    status: "successful",
    occurredAt: s.paid_at.toISOString(),
    recordedAt: s.paid_at.toISOString(),
  }));
  const showSetup = payments.length === 0 && !(await pool.query("SELECT 1 FROM sales LIMIT 1")).rowCount;
  return { showSetup, ...readReceipts(merchantId, locations.rows, payments, asOf) };
}
