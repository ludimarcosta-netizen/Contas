"use client";

import Image from "next/image";
import { useActionState } from "react";
import { updateLogo } from "./actions";

export function LogoForm({ id, revision }: { id: number; revision?: string | null }) {
  const [result, action, pending] = useActionState(updateLogo.bind(null, id), null);
  const version = result?.revision ?? revision;
  return <form action={action} className="municipal-transfer-form">
    <fieldset className="form-section">
      <legend>Logo da entidade</legend>
      {version && <Image alt="Logo atual" width={64} height={64} className="entity-logo wide"
        src={`/logos/${id}?v=${version}`} />}
      <label className="wide">Arquivo da logo (PNG, JPEG ou WebP, até 2 MB)
        <input type="file" name="logo" accept="image/png,image/jpeg,image/webp" required />
      </label>
      {result && <p className="notice wide" role={result.error ? "alert" : "status"}>{result.message}</p>}
      <div className="wide"><button disabled={pending}>{pending ? "Salvando…" : "Salvar logo"}</button></div>
    </fieldset>
  </form>;
}
