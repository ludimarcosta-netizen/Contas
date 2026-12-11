import { redirect } from "next/navigation";
import { account } from "../../lib/auth";
import { LoginForm } from "../forms";

export default async function SignInPage() {
  const user = await account();
  if (user) redirect(user.role === "admin" ? "/admin" : "/painel");
  return <section className="panel login">
    <h1>Acesso ao sistema</h1><p>Entre com seu e-mail e sua senha.</p>
    <LoginForm />
  </section>;
}
