import type { Metadata } from "next";
import { Layers, Store } from "lucide-react";
import { currentOwner } from "../lib/server/owner-access";
import { ownerIdentity } from "../lib/server/access";
import {TenantProvider} from "../components/merchant-context";
import { MerchantMenu } from "../components/merchant-menu";
import "./style.css";

export const metadata: Metadata = {
  title: "Buku Cabang · Merchant",
  description: "Penerimaan harian seluruh cabang merchant.",
};

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const demo = process.env.MERCHANT_MODE === "demo";
  const owner = demo ? currentOwner() : await ownerIdentity();
  return (
    <html lang="id">
      <body>
        <a className="skip" href="#content">
          Langsung ke konten
        </a>
        {!demo && owner ? (
          <div className="merchant-shell">
            <MerchantMenu business={owner.merchantName} />
            <TenantProvider value={owner.merchantId}><div id="content">{children}</div></TenantProvider>
          </div>
        ) : (
          <>
            <header>
              <div className="bar">
                <a className="brand" href="/dashboard">
                  <span className="brandmark">
                    <Layers size={22} />
                  </span>
                  Buku Cabang
                </a>
                <nav aria-label="Utama">
                  <a href="/dashboard">Dashboard</a>
                </nav>
                <div className="account">
                  <Store size={19} />
                  <span>
                    {owner?.merchantName ?? "Portal merchant"}
                    <small>Pemilik merchant</small>
                  </span>
                </div>
              </div>
            </header>
            <div id="content">{children}</div>
          </>
        )}
      </body>
    </html>
  );
}
