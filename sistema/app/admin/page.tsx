import Link from "next/link";
import { tramitaAccount } from "../../lib/accounting";
import { linkTramita } from "../painel/prestacoes/actions";
import { listMembers } from "../../lib/admin";
import { requireAdmin } from "../../lib/auth";
import { entities } from "../../lib/expenses";
import { municipalAuthorizations, municipalTransfers } from "../../lib/transfers";
import { logout } from "../actions";
import { LogoForm } from "../logos/form";
import { EntityAccordion, EntityForm, MemberForm, MunicipalAuthorizationForm, MunicipalTransferForm } from "./forms";

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  await requireAdmin();
  const tramita = (await searchParams).tramita;
  const organizations = entities().map(({ id, name, logo_revision }) => ({ id, name, logo_revision }));
  const members = listMembers();
  const transfers = municipalTransfers().map(row => ({ ...row }));
  const authorizations = municipalAuthorizations().map(row => ({ ...row }));
  const currentYear = new Date().getFullYear();

  return <>
    <section className="workspace-intro results">
      <div><h1>Administração geral</h1><p>Cadastro de entidades e responsáveis.</p></div>
      <nav className="workspace-actions" aria-label="Ações da administração">
        <Link className="secondary" href="/admin/conferencia">Índice de conferência</Link>
        <form action={logout}><button className="secondary">Sair</button></form>
      </nav>
    </section>
    {tramita && <p className="notice" role="status">{tramita === "salvo" ? "Conta do Tramita vinculada." : tramita === "duplicado" ? "Conta já vinculada a outra entidade." : "Não foi possível localizar a conta de pessoa jurídica. Confira o CNPJ e a integração."}</p>}
    <div className="dashboard">
      <section className="panel"><h2>Nova entidade</h2><EntityForm /></section>
      <section className="panel"><h2>Novo responsável</h2><MemberForm entities={organizations} /></section>
    </div>
    <section className="panel">
      <h2>Entidades e responsáveis</h2>
      {!organizations.length && <p className="empty">Nenhuma entidade cadastrada.</p>}
      {organizations.map(entity => {
        const linked = members.filter(member => member.entity_id === entity.id).map(({ id, name, email, position, has_signer }) => ({ id, name, email, position, has_signer }));
        return <EntityAccordion key={entity.id} id={entity.id} name={entity.name} members={linked}>
          <MunicipalTransferForm id={entity.id} currentYear={currentYear} transfers={transfers.filter(row => row.entity_id === entity.id)} />
          <MunicipalAuthorizationForm id={entity.id} currentYear={currentYear} authorizations={authorizations.filter(row => row.entity_id === entity.id)} />
          <form className="accounting-fields" action={linkTramita.bind(null, entity.id)}>
            <label>Conta de pessoa jurídica no Tramita <input name="account" required inputMode="numeric" placeholder="CNPJ da entidade" maxLength={18} /></label>
            <button className="secondary">Vincular pelo CNPJ</button>
            {tramitaAccount(entity.id) && <span>Conta vinculada</span>}
          </form>
          <LogoForm id={entity.id} revision={entity.logo_revision} />
        </EntityAccordion>;
      })}
    </section>
  </>;
}
