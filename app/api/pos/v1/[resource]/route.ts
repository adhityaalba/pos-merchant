import { NextRequest, NextResponse } from "next/server";
import {
  cashier,
  cashierCookie,
  cookieOptions,
  signInCashier,cashierPool,
} from "../../../../../lib/server/access";
import { transaction } from "../../../../../lib/server/db";
import {
  activeRights,
  refreshLicense,
} from "../../../../../lib/server/license";
import { Problem, uuid } from "../../../../../lib/server/input";
import { hash } from "../../../../../lib/server/secrets";
import { checkout, receipt } from "../../../../../lib/server/sales";

type Context = RouteContext<"/api/pos/v1/[resource]">;
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
async function body(req: NextRequest) {
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
    throw new Problem(415, "Kirim JSON.");
  const reader = req.body?.getReader();
  if (!reader) throw new Problem(400, "Data kosong.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.length;
    if (size > 16384) {
      await reader.cancel();
      throw new Problem(413, "Data terlalu besar.");
    }
    chunks.push(part.value);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString());
    if (!data || typeof data !== "object" || Array.isArray(data))
      throw new Error();
    return data;
  } catch {
    throw new Problem(400, "Data tidak valid.");
  }
}
async function handle(req: NextRequest, ctx: Context) {
  try {
    const { resource } = await ctx.params;
    const post = req.method === "POST";
    const origin = req.headers.get("origin");
    if (post && origin && origin !== new URL(req.url).origin)
      throw new Problem(403, "Asal permintaan ditolak.");
    const input = post ? await body(req) : {};
    const token = req.cookies.get(cashierCookie)?.value;
    if (post && resource === "login") {
      const fresh = await signInCashier(input.businessCode,input.email,input.password,token);
      const response = json({ ok: true });
      response.cookies.set(cashierCookie, fresh, cookieOptions);
      return response;
    }
    if (!token) throw new Problem(401, "Silakan masuk sebagai kasir.");
    const pool=await cashierPool(token);
    if (post && resource === "logout") {
      await pool.query("DELETE FROM sessions WHERE token_hash=$1", [
        hash(token),
      ]);
      const response = json({ ok: true });
      response.cookies.set(cashierCookie, "", { ...cookieOptions, maxAge: 0 });
      return response;
    }
    if (!(await pool.query("SELECT 1 FROM sessions WHERE token_hash=$1 AND terminal_slot IS NOT NULL AND expires_at>now()",[hash(token)])).rowCount)
      throw new Problem(401,"Silakan masuk sebagai kasir.");
    await refreshLicense(pool);
    return json(
      await transaction(pool,async (db) => {
        const rights = await activeRights(db);
        const actor = await cashier(db, token, rights.limits);
        if (!post && resource === "catalog") {
          const { rows: products } = await db.query(
            "SELECT id,name,price,stock FROM products WHERE branch_id=$1 ORDER BY name",
            [actor.branch_id],
          );
          const { rows: recent } = await db.query(
            `SELECT id,paid_at,total::float8 AS total FROM sales
          WHERE staff_id=$1 AND branch_id=$2 ORDER BY paid_at DESC,id LIMIT 10`,
            [actor.id, actor.branch_id],
          );
          return {
            branch: actor.branch,
            branchId: actor.branch_id,
            cashierId: actor.id,
            products,
            recent,
          };
        }
        if (post && resource === "sales") return checkout(db, actor, input);
        if (!post && resource === "sales")
          return receipt(db, actor, uuid(req.nextUrl.searchParams.get("id")));
        throw new Problem(404, "Endpoint tidak ditemukan.");
      }),
    );
  } catch (error) {
    if (!(error instanceof Problem))
      console.error(
        "Kesalahan layanan POS",
        error instanceof Error ? error.name : "unknown",
      );
    return error instanceof Problem
      ? json({ error: error.message }, error.status)
      : json({ error: "Layanan sementara tidak tersedia." }, 500);
  }
}
export { handle as POST, handle as GET };
