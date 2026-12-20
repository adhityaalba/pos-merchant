import type { Pool, PoolClient } from "pg";
import { transaction } from "./db";
import { Problem, value } from "./input";

type Rights = {
  client_id: string;
  access_status: string;
  valid_until: string;
  refresh_after: string;
  limits: { branches?: number; terminals?: number };
};
function platform(path: string, init: RequestInit) {
  const url = new URL("/api/v1/merchant/" + path, process.env.PLATFORM_URL);
  if (
    url.protocol !== "https:" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  )
    throw new Error("PLATFORM_URL memerlukan HTTPS.");
  return fetch(url, {
    ...init,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  });
}

export async function activateRemote(
  code: unknown,
  expectedClient?: string,
  invitation?: { owner_email: string; request_key: string },
) {
  const activation_code = value(code, "Kode aktivasi");
  const res = await platform("activate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      activation_code,
      app_version: "1.0",
      expected_client_id: expectedClient,
      ...invitation,
    }),
  }).catch(() => {
    throw new Problem(503, "Platform belum dapat dihubungi.");
  });
  const data = await res.json();
  if (!res.ok)
    throw new Problem(res.status, data.error?.message ?? "Aktivasi ditolak.");
  if (expectedClient && expectedClient !== data.client_id)
    throw new Problem(409, "Kode pengganti harus milik merchant ini.");
  return data;
}
export async function saveInstallation(
  db: PoolClient,
  data: Awaited<ReturnType<typeof activateRemote>>,
) {
  await db.query(
    `INSERT INTO business(client_id,name,installation_token,rights) VALUES ($1,$2,$3,$4)
    ON CONFLICT(singleton) DO UPDATE SET name=excluded.name, installation_token=excluded.installation_token,
    rights=excluded.rights WHERE business.client_id=excluded.client_id`,
    [
      data.client_id,
      data.business_name || "Merchant",
      data.installation_token,
      data.entitlements,
    ],
  );
}

// Commit remote denials even if the caller's subsequent business operation is refused.
export async function refreshLicense(pool: Pool, force = false) {
  await transaction(pool, async (db) => {
    const {
      rows: [b],
    } = await db.query("SELECT * FROM business FOR UPDATE");
    if (!b) throw new Problem(403, "Aktifkan merchant terlebih dahulu.");
    const old: Rights = b.rights;
    if (!force && Date.parse(old.refresh_after) > Date.now()) return;
    const res = await platform("entitlements", {
      headers: { Authorization: "Bearer " + b.installation_token },
    }).catch(() => null);
    if (!res || res.status >= 500 || res.status === 429) {
      if (force) throw new Problem(503, "Platform belum dapat dihubungi.");
      return;
    }
    const rights = res.ok ? await res.json() : null;
    if (rights?.client_id === b.client_id) {
      await db.query("UPDATE business SET rights=$1", [rights]);
    } else {
      await db.query("UPDATE business SET rights=$1", [
        {
          ...old,
          access_status: "denied",
          limits: {},
          valid_until: new Date().toISOString(),
          refresh_after: new Date(Date.now() + 60000).toISOString(),
        },
      ]);
    }
  });
}

export async function activeRights(db: PoolClient): Promise<Rights> {
  const {
    rows: [b],
  } = await db.query("SELECT rights FROM business FOR UPDATE");
  if (
    b?.rights.access_status !== "active" ||
    !(Date.parse(b.rights.valid_until) > Date.now())
  )
    throw new Problem(
      403,
      "Izin operasional tidak aktif. Periksa langganan atau sinkronkan lisensi.",
    );
  return b.rights;
}
