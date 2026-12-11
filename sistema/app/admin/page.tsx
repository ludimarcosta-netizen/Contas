import { listMembers } from "../../lib/admin";
import { requireAdmin } from "../../lib/auth";
import { entities } from "../../lib/expenses";
import { municipalAuthorizations, municipalTransfers } from "../../lib/transfers";
import { logout } from "../actions";
import { LogoForm } from "../logos/form";
import { EntityAccordion, EntityForm, MemberForm, MunicipalAuthorizationForm, MunicipalTransferForm } from "./forms";

export default async function AdminPage() {
  await requireAdmin();
  const organizations = entities().map(({ id, name, has_logo }) => ({ id, name, hasLogo: Boolean(has_logo) }));
  const members = listMembers();
  const transfers = municipalTransfers().map(row => ({ ...row }));
  const authorizations = municipalAuthorizations().map(row => ({ ...row }));
  const currentYear = new Date().getFullYear();

  return <>
    <section className="workspace-intro results">
      <div><h1>Administração geral</h1><p>Cadastro de entidades e responsáveis.</p></div>
      <form action={logout}><button className="secondary">Sair</button></form>
    </section>
    <div className="dashboard">
      <section className="panel"><h2>Nova entidade</h2><EntityForm /></section>
      <section className="panel"><h2>Novo responsável</h2><MemberForm entities={organizations} /></section>
    </div>
    <section className="panel">
      <h2>Entidades e responsáveis</h2>
      {!organizations.length && <p className="empty">Nenhuma entidade cadastrada.</p>}
      {organizations.map(entity => {
        const linked = members.filter(member => member.entity_id === entity.id).map(({ id, name, email }) => ({ id, name, email }));
        return <EntityAccordion key={entity.id} id={entity.id} name={entity.name} members={linked}>
          <MunicipalTransferForm id={entity.id} currentYear={currentYear} transfers={transfers.filter(row => row.entity_id === entity.id)} />
          <MunicipalAuthorizationForm id={entity.id} currentYear={currentYear} authorizations={authorizations.filter(row => row.entity_id === entity.id)} />
          <LogoForm id={entity.id} hasLogo={entity.hasLogo} />
        </EntityAccordion>;
      })}
    </section>
  </>;
}
