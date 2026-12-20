export class Problem extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export function value(input: unknown, label: string, max = 100) {
  if (typeof input !== "string" || !input.trim() || input.trim().length > max)
    throw new Problem(400, label + " tidak valid.");
  return input.trim();
}
export function email(input: unknown) {
  const result = value(input, "Email", 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result))
    throw new Problem(400, "Email tidak valid.");
  return result;
}
export function password(input: unknown) {
  if (typeof input !== "string" || input.length < 12 || input.length > 256)
    throw new Problem(400, "Gunakan kata sandi 12–256 karakter.");
  return input;
}
export function isUuid(input: unknown): input is string {
  return (
    typeof input === "string" &&
    /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input)
  );
}
export function uuid(input: unknown) {
  if (!isUuid(input)) throw new Problem(400, "ID tidak valid.");
  return input.toLowerCase();
}
export function integer(input: unknown, max: number) {
  if (
    typeof input !== "number" ||
    !Number.isSafeInteger(input) ||
    input < 1 ||
    input > max
  )
    throw new Problem(400, "Jumlah atau harga di luar batas.");
  return input;
}
