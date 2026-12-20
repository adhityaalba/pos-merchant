import { redirect } from "next/navigation";
import { ownerSession } from "../../lib/server/access";
import { directory } from "../../lib/server/directory";
import { selectMerchant, signOut } from "../operations";
export default async function Businesses() {
  const session = await ownerSession();
  if (!session) redirect("/login");
  const { rows } = await directory().query(
    "SELECT m.client_id,name,code FROM merchants m JOIN memberships u USING(client_id) WHERE account_id=$1 AND state='ready' ORDER BY name",
    [session.account_id],
  );
  return (
    <main className="workspace">
      <section className="sheet narrow">
        <h1>Pilih usaha</h1>
        {rows.map((m) => (
          <form className="operation" key={m.client_id} action={selectMerchant}>
            <input type="hidden" name="merchant" value={m.client_id} />
            <button>
              {m.name} · {m.code}
            </button>
          </form>
        ))}
        <form action={signOut}>
          <button>Keluar</button>
        </form>
      </section>
    </main>
  );
}
