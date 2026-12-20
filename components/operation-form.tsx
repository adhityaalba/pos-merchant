"use client";
import { useActionState } from "react";
import { useMerchantId } from "./merchant-context";
import { operate } from "../app/operations";

export function OperationForm({
  op,
  button,
  children,
}: {
  op: string;
  button: string;
  children?: React.ReactNode;
}) {
  const merchantId = useMerchantId();
  const [message, action, pending] = useActionState(operate, "");
  return (
    <form className="operation" action={action}>
      <input type="hidden" name="merchantId" value={merchantId} />
      <input type="hidden" name="op" value={op} />
      {children}
      <button disabled={pending}>{pending ? "Memproses…" : button}</button>
      {message && <p role="alert">{message}</p>}
    </form>
  );
}
