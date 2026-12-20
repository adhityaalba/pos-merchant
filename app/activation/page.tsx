import { OperationForm } from "../../components/operation-form";
export default function Activation() {
  return (
    <main className="workspace">
      <section className="sheet narrow">
        <h1>Aktivasi merchant</h1>
        <OperationForm op="activate" button="Aktifkan merchant">
          <label>
            Kode aktivasi platform
            <input name="code" required autoComplete="off" />
          </label>
          <label>
            Email pemilik
            <input name="email" type="email" required autoComplete="username" />
            <small>
              Gunakan email yang didaftarkan pada klien di platform.
            </small>
          </label>
          <label>
            Kata sandi
            <input
              name="password"
              type="password"
              required
              autoComplete="off"
            />
            <small>
              Akun baru minimal 12 karakter. Untuk akun yang sudah ada, gunakan
              kata sandi akun tersebut.
            </small>
          </label>
        </OperationForm>
        <p>
          <a href="/login">Masuk ke usaha aktif</a>
        </p>
      </section>
    </main>
  );
}
