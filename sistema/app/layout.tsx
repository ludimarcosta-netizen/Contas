import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "./portal.css";
import { PdfViewer } from "./pdf-viewer";

export const metadata: Metadata = {
  title: "Transparência das Entidades | Chapadão do Céu",
  description: "Consulte despesas das entidades que recebem recursos públicos de Chapadão do Céu.",
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body>
    <a className="skip" href="#conteudo">Ir para o conteúdo</a>
    <header><nav className="shell flex flex-wrap items-center justify-between gap-4" aria-label="Principal">
      <Link href="/" className="brand"><span className="mark" aria-hidden="true">▤</span><span>Transparência das Entidades<small>Chapadão do Céu · GO</small></span></Link>
      <Link href="/painel" className="secondary">Acesso ao sistema</Link>
    </nav></header>
    <main id="conteudo" className="shell"><PdfViewer>{children}</PdfViewer></main>
    <footer className="shell">Chapadão do Céu · Consulta pública de despesas</footer>
  </body></html>;
}
