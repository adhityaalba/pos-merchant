import { notFound } from "next/navigation";
import { UsersRound, Plus, ArrowLeft } from "lucide-react";
import { requireOwner } from "../../lib/server/access";
import { isUuid } from "../../lib/server/input";
import { reportDay } from "../../lib/server/receipts";
import { OperationForm } from "../../components/operation-form";

type Employee = {
  id: string;
  full_name: string | null;
  email: string;
  phone: string | null;
  birth_date: string | null;
  branch_id: string;
  branch: string;
};
const employeeQuery = `SELECT s.id,s.full_name,s.email,s.phone,s.birth_date::text,s.branch_id,b.name AS branch
  FROM staff s JOIN branches b ON b.id=s.branch_id`;
export default async function Employees({
  searchParams,
}: PageProps<"/karyawan">) {
  const {pool}=await requireOwner();
  const params = await searchParams;
  const selected = params.profil;
  if (selected !== undefined) {
    if (selected !== "baru" && !isUuid(selected)) notFound();
    const person =
      selected === "baru"
        ? undefined
        : (
            await pool.query<Employee>(employeeQuery + " WHERE s.id=$1", [
              selected,
            ])
          ).rows[0];
    if (selected !== "baru" && !person) notFound();
    const branches = person
      ? []
      : (await pool.query("SELECT id,name,code FROM branches ORDER BY slot"))
          .rows;
    return (
      <main className="workspace employees">
        <a className="back employee-back" href="/karyawan">
          <ArrowLeft size={16} />
          Daftar karyawan
        </a>
        <h1>{person ? "Profil karyawan" : "Tambah karyawan"}</h1>
        <div className="employee-panels">
          <section className="sheet">
            <h2>Data karyawan</h2>
            {person || branches.length ? (
              <OperationForm
                op={person ? "employee-edit" : "employee-add"}
                button={person ? "Simpan profil" : "Buat akun karyawan"}
              >
                {!person && params.persiapan === "1" && <input type="hidden" name="persiapan" value="1"/>}
                {person && (
                  <>
                    <input type="hidden" name="staff" value={person.id} />
                    <input
                      type="hidden"
                      name="branch"
                      value={person.branch_id}
                    />
                  </>
                )}
                <label>
                  Nama lengkap
                  <input
                    name="name"
                    maxLength={100}
                    defaultValue={person?.full_name ?? ""}
                    required
                  />
                </label>
                <label>
                  Email untuk login
                  <input
                    name="email"
                    type="email"
                    maxLength={200}
                    defaultValue={person?.email}
                    required
                  />
                </label>
                <label>
                  Tanggal lahir (opsional)
                  <input
                    type="date"
                    name="birthDate"
                    max={reportDay(new Date())}
                    defaultValue={person?.birth_date ?? ""}
                  />
                </label>
                <label>
                  Nomor telepon (opsional)
                  <input
                    name="phone"
                    type="tel"
                    maxLength={32}
                    defaultValue={person?.phone ?? ""}
                  />
                </label>
                {person ? (
                  <p>Cabang tugas · {person.branch}</p>
                ) : (
                  <>
                    <label>
                      Cabang tugas
                      <select name="branch" required>
                        {(params.persiapan === "1" ? branches.slice(0, 1) : branches).map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.code} · {b.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Kata sandi awal
                      <input
                        type="password"
                        name="password"
                        autoComplete="new-password"
                        minLength={12}
                        maxLength={256}
                        required
                      />
                      <small>Minimal 12 karakter.</small>
                    </label>
                  </>
                )}
              </OperationForm>
            ) : (
              <p>
                <a href="/kelola">Tambahkan cabang</a> untuk menugaskan
                karyawan.
              </p>
            )}
          </section>
          {person && (
            <section className="sheet">
              <h2>Ganti kata sandi</h2>
              <p>Karyawan masuk kembali ke kasir dengan kata sandi baru.</p>
              <OperationForm op="cashier-password" button="Simpan kata sandi">
                <input type="hidden" name="staff" value={person.id} />
                <input type="hidden" name="branch" value={person.branch_id} />
                <label>
                  Kata sandi baru
                  <input
                    type="password"
                    name="password"
                    minLength={12}
                    maxLength={256}
                    autoComplete="new-password"
                    required
                  />
                  <small>Minimal 12 karakter.</small>
                </label>
              </OperationForm>
            </section>
          )}
        </div>
      </main>
    );
  }
  const { rows } = await pool.query<Employee>(
    employeeQuery + " ORDER BY lower(coalesce(s.full_name,s.email)),s.id",
  );
  return (
    <main className="workspace employees">
      <div className="heading">
        <h1>Karyawan</h1>
        <a className="employee-add" href="/karyawan?profil=baru">
          <Plus size={17} />
          Tambah karyawan
        </a>
      </div>
      {params.saved === "1" && <p role="status">Data karyawan tersimpan.</p>}
      <section className="panel">
        <div className="panel-head">
          <UsersRound size={22} />
          <h2>Daftar karyawan</h2>
        </div>
        {rows.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Nama dan email</th>
                  <th>Cabang tugas</th>
                  <th>Nomor telepon</th>
                  <th>Profil</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <th scope="row">
                      {p.full_name ?? "Nama belum diisi"}
                      <small>{p.email}</small>
                    </th>
                    <td>{p.branch}</td>
                    <td>{p.phone ?? "—"}</td>
                    <td>
                      <a
                        className="profile-link"
                        href={"/karyawan?profil=" + p.id}
                      >
                        Kelola profil
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">Belum ada karyawan terdaftar.</p>
        )}
      </section>
    </main>
  );
}
