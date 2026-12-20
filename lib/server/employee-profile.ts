import { reportDay } from "./receipts";
import { email, Problem, value } from "./input";

export function employeeProfile(form: FormData) {
  const name = value(form.get("name"), "Nama lengkap");
  const address = email(form.get("email"));
  const dob = form.get("birthDate") || null;
  const phone = String(form.get("phone") ?? "").trim() || null;
  if (dob !== null) {
    if (
      typeof dob !== "string" ||
      !/^[0-9]{4}-\d{2}-\d{2}$/.test(dob) ||
      dob.startsWith("0000") ||
      dob > reportDay(new Date())
    )
      throw new Problem(400, "Tanggal lahir tidak valid.");
    const date = new Date(dob + "T00:00:00Z");
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== dob)
      throw new Problem(400, "Tanggal lahir tidak valid.");
  }
  if (
    phone !== null &&
    (phone.length > 32 ||
      !/^\+?[0-9 ()-]+$/.test(phone) ||
      !/^\d{6,15}$/.test(phone.replace(/\D/g, "")))
  )
    throw new Problem(400, "Masukkan nomor telepon dengan 6–15 digit.");
  return { name, address, dob, phone };
}
