import { listMembers } from "../../lib/admin";
import { requireAdmin } from "../../lib/auth";
import { entities } from "../../lib/expenses";
import { logout } from "../actions";
import { EntityForm, MemberForm } from "./forms";

export default async function AdminPage() {
  await requireAdmin();
  const organizations = entities().map(({ id, name }) => ({ id, name }));
  const members = listMembers();

  return <>
    <section className="intro results">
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
        const linked = members.filter(member => member.entity === entity.name);
        return <details key={entity.id}>
          <summary>{entity.name}<strong>{linked.length} responsável(is)</strong></summary>
          {!linked.length && <p className="entry-body">Nenhum responsável vinculado.</p>}
          <ul className="entries">{linked.map(member => <li key={member.id}>
            <span>{member.name ?? member.email}</span>{member.name && <span>{member.email}</span>}
          </li>)}</ul>
        </details>;
      })}
    </section>
  </>;
}
