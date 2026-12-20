import { OperationForm } from "../../components/operation-form";
export default function Login() {
  return (
    <main className="workspace">
      <section className="sheet narrow">
        <h1>Masuk pemilik</h1>
        <OperationForm op="login" button="Masuk">
          <label>
            Email pemilik atau username
            <input name="email" required autoComplete="username" />
          </label>
          <label>
            Kata sandi
            <input
              name="password"
              type="password"
              required
              autoComplete="current-password"
            />
          </label>
        </OperationForm>
        <p>
          <a href="/activation">Aktifkan usaha baru</a>
        </p>
      </section>
    </main>
  );
}
