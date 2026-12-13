import Link from "next/link";
import { RecoveryForms } from "./form";

export default function PasswordRecoveryPage() {
  return <section className="panel login password-recovery">
    <h1>Esqueci minha senha</h1>
    <p>Informe seu e-mail cadastrado para receber um código válido por 15 minutos.</p>
    <RecoveryForms />
    <p><Link href="/entrar">Voltar para o acesso</Link></p>
  </section>;
}
