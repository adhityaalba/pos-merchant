"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { directory } from "../lib/server/directory";
import { activateMerchant } from "../lib/server/provision";
import { transaction } from "../lib/server/db";
import {
  signInOwner,
  cookieOptions,
  ownerCookie,
  requireOwner,
} from "../lib/server/access";
import {
  activeRights,
  activateRemote,
  saveInstallation,
  refreshLicense,
} from "../lib/server/license";
import {
  email,
  integer,
  password,
  Problem,
  uuid,
  value,
} from "../lib/server/input";
import { employeeProfile } from "../lib/server/employee-profile";
import { adjustStock } from "../lib/server/inventory";
import { hash, passwordHash, secret } from "../lib/server/secrets";

export async function operate(_prev: string, form: FormData) {
  const op = form.get("op");
  const get = (key: string) => form.get(key);
  const owner =
    op !== "login" && op !== "activate" ? await requireOwner() : null;
  let target = op === "login" ? "/dashboard" : op === "activate" ? "/kelola" : "/kelola?saved=1";
  try {
    if (owner && get("merchantId") !== owner.merchantId)
      throw new Problem(
        409,
        "Pilihan usaha sudah berubah. Muat ulang halaman.",
      );
    if (!owner) {
      const id = op === "activate" ? await activateMerchant(form) : undefined;
      const result = await signInOwner(get("email"), get("password"), id);
      (await cookies()).set(ownerCookie, result.token, cookieOptions);
      if (!result.selected) target = "/usaha";
    } else if (op === "sync") {
      await refreshLicense(owner.pool, true);
    } else if (op === "replace") {
      const data = await activateRemote(get("code"), owner.merchantId);
      await transaction(owner.pool, (db) => saveInstallation(db, data));
    } else {
      await refreshLicense(owner.pool);
      await transaction(owner.pool, async (db) => {
        const rights = await activeRights(db);
        if (op === "branch") {
          const {
            rows: [{ slot }],
          } = await db.query("SELECT count(*)::int+1 AS slot FROM branches");
          if (slot > (rights.limits.branches ?? 0))
            throw new Problem(403, "Kuota cabang penuh.");
          await db.query(
            "INSERT INTO branches(name,code,slot) VALUES ($1,$2,$3)",
            [value(get("name"), "Nama"), value(get("code"), "Kode", 20), slot],
          );
          return;
        }
        const branchId = uuid(get("branch"));
        const {
          rows: [branch],
        } = await db.query("SELECT slot FROM branches WHERE id=$1", [branchId]);
        if (!branch || branch.slot > (rights.limits.branches ?? 0))
          throw new Problem(403, "Cabang tidak tersedia.");
        if (op === "stock") {
          await adjustStock(db, owner.id, branchId, form);
        } else if (op === "product") {
          await db.query(
            `INSERT INTO products(branch_id,name,price,stock) VALUES ($1,$2,$3,$4)
            ON CONFLICT(branch_id,name) DO UPDATE SET price=excluded.price`,
            [
              branchId,
              value(get("name"), "Nama"),
              integer(Number(get("price")), 100000000),
              get("itemType") === "goods" ? 0 : null,
            ],
          );
        } else if (op === "cashier-password") {
          const id = uuid(get("staff"));
          const updated = await db.query(
            "UPDATE staff SET password_hash=$3 WHERE id=$1 AND branch_id=$2",
            [id, branchId, await passwordHash(password(get("password")))],
          );
          if (!updated.rowCount)
            throw new Problem(404, "Kasir tidak ditemukan di cabang ini.");
          await db.query("DELETE FROM sessions WHERE staff_id=$1", [id]);
        } else if (op === "employee-edit") {
          const id = uuid(get("staff"));
          const profile = employeeProfile(form);
          const {
            rows: [current],
          } = await db.query(
            "SELECT email FROM staff WHERE id=$1 AND branch_id=$2 FOR UPDATE",
            [id, branchId],
          );
          if (!current)
            throw new Problem(404, "Karyawan tidak ditemukan di cabang ini.");
          await db.query(
            "UPDATE staff SET full_name=$2,birth_date=$3,phone=$4,email=$5 WHERE id=$1",
            [id, profile.name, profile.dob, profile.phone, profile.address],
          );
          if (current.email !== profile.address)
            await db.query("DELETE FROM sessions WHERE staff_id=$1", [id]);
        } else if (op === "employee-add") {
          const profile = employeeProfile(form);
          await db.query(
            "INSERT INTO staff(branch_id,email,password_hash,full_name,birth_date,phone) VALUES ($1,$2,$3,$4,$5,$6)",
            [
              branchId,
              profile.address,
              await passwordHash(password(get("password"))),
              profile.name,
              profile.dob,
              profile.phone,
            ],
          );
        } else if (op === "cashier") {
          await db.query(
            "INSERT INTO staff(branch_id,email,password_hash) VALUES ($1,$2,$3)",
            [
              branchId,
              email(get("email")),
              await passwordHash(password(get("password"))),
            ],
          );
        } else throw new Problem(400, "Operasi tidak dikenal.");
      });
    }
  } catch (error) {
    if (error instanceof Problem) return error.message;
    if ((error as { code?: string }).code === "23505")
      return "Kode atau email sudah terdaftar.";
    console.error(
      "Kesalahan operasi merchant",
      error instanceof Error ? error.name : "unknown",
    );
    return "Layanan sementara tidak tersedia.";
  }
  if ((op === "employee-add" || op === "stock") && get("persiapan") === "1")
    redirect("/kelola?saved=1");
  if (
    op === "employee-add" ||
    op === "employee-edit" ||
    op === "cashier-password"
  )
    redirect("/karyawan?saved=1");
  if (op === "stock")
    redirect("/stok?branch=" + uuid(get("branch")) + "&saved=1");
  redirect(target);
}
export async function signOut() {
  const jar = await cookies();
  await directory().query("DELETE FROM owner_sessions WHERE token_hash=$1", [
    hash(jar.get(ownerCookie)?.value ?? ""),
  ]);
  jar.delete(ownerCookie);
  redirect("/login");
}

export async function selectMerchant(form: FormData) {
  const jar = await cookies(),
    id = uuid(form.get("merchant"));
  const token=secret("owner");
  const updated = await directory().query(
    `UPDATE owner_sessions s SET client_id=$2,token_hash=$3 WHERE token_hash=$1 AND expires_at>now()
    AND EXISTS(SELECT 1 FROM memberships u JOIN merchants m USING(client_id) WHERE u.client_id=$2 AND u.account_id=s.account_id AND m.state='ready')`,
    [hash(jar.get(ownerCookie)?.value ?? ""), id,hash(token)],
  );
  if(updated.rowCount) jar.set(ownerCookie,token,cookieOptions);
  redirect(updated.rowCount ? "/dashboard" : "/usaha");
}
