import { redirect } from "next/navigation";
import { account } from "../../lib/auth";
import { LoginForm } from "../forms";

export default async function SignInPage({ searchParams }: PageProps<"/entrar">) {
  const user = await account(true);
  if (user) redirect(user.role === "admin" ? "/admin" : user.password_pending ? "/alterar-senha" : "/painel");
  return <section className="panel login">
    <h1>Acesso ao sistema</h1><p>Entre com seu e-mail e sua senha.</p>
    {(await searchParams).senha === "alterada" && <p role="status" className="notice">Senha alterada. Entre com sua nova senha.</p>}
    <LoginForm />
  </section>;
}
