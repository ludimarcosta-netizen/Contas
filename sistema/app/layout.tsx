import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "./portal.css";
import "./public-layout.css";
import municipalBrand from "./brand/chapadao-do-ceu.webp";
import ultimateBrand from "./brand/ultimate.webp";
import { PdfViewer } from "./pdf-viewer";

export const metadata: Metadata = {
  title: "Transparência das Entidades | Chapadão do Céu",
  description: "Consulte despesas das entidades que recebem recursos públicos de Chapadão do Céu.",
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body>
    <a className="skip" href="#conteudo">Ir para o conteúdo</a>
    <header className="site-header"><nav className="shell header-content" aria-label="Principal">
      <Link href="/" className="brand">
        <Image src={municipalBrand} alt="" width={68} priority className="municipal-brand" />
        <span>Transparência das Entidades<small>Chapadão do Céu · GO</small></span>
      </Link>
      <Link href="/painel" className="secondary header-access">Acesso ao sistema <span aria-hidden="true">↗</span></Link>
    </nav></header>
    <main id="conteudo" className="shell"><PdfViewer>{children}</PdfViewer></main>
    <footer className="site-footer">
      <div className="shell">
        <div className="footer-identity"><strong>Chapadão do Céu · GO</strong><span>Transparência das Entidades</span></div>
        <div className="footer-credit">
          <span>Desenvolvido por</span>
          <Image src={ultimateBrand} alt="Ultimate Soluções e Tecnologia Ltda." width={136} className="footer-creator-logo" />
        </div>
      </div>
    </footer>
  </body></html>;
}
