import { redirect } from "next/navigation";
import { account } from "../../lib/auth";
import { logout } from "../actions";
import { ChangePasswordForm } from "./form";

export default async function ChangePasswordPage() {
  const user = await account(true);
  if (!user) redirect("/entrar");
  if (user.role === "admin") redirect("/admin");
  if (!user.password_pending) redirect("/painel");
  return <section className="panel login stack">
    <div><h1>Altere sua senha temporária</h1><p>Escolha uma senha própria para continuar para o painel.</p></div>
    <ChangePasswordForm />
    <form action={logout}><button className="secondary">Sair</button></form>
  </section>;
}
