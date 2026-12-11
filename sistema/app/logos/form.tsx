"use client";

import Image from "next/image";
import { useActionState } from "react";
import { updateLogo } from "./actions";

export function LogoForm({ id, hasLogo }: { id: number; hasLogo: boolean }) {
  const [result, action, pending] = useActionState(updateLogo.bind(null, id), null);
  return <form action={action} className="municipal-transfer-form">
    <fieldset className="form-section">
      <legend>Logo da entidade</legend>
      {(hasLogo || result?.revision) && <Image alt="Logo atual" width={64} height={64} unoptimized className="entity-logo wide"
        src={"/logos/" + id + (result?.revision ? "?v=" + result.revision : "")} />}
      <label className="wide">Arquivo da logo (PNG, JPEG ou WebP, até 2 MB)
        <input type="file" name="logo" accept="image/png,image/jpeg,image/webp" required />
      </label>
      {result && <p className="notice wide" role={result.error ? "alert" : "status"}>{result.message}</p>}
      <div className="wide"><button disabled={pending}>{pending ? "Salvando…" : "Salvar logo"}</button></div>
    </fieldset>
  </form>;
}
