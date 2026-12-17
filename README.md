# Portal de Transparência das Entidades

Primeira versão local de Chapadão do Céu. O escopo do produto está no [PRD](PRD.md).

## Executar

Com Node.js 24 e npm, dentro de `sistema/`:

```powershell
npm ci
npm run admin -- administrador@example.org
npm run dev
```

Acesse http://127.0.0.1:3105. Crie a primeira conta de administrador em um terminal privado. A senha inicial aparece uma vez nesse terminal. Entre pelo menu **Acesso ao sistema**, cadastre as entidades e vincule os responsáveis pelo painel de administração. Cada e-mail identifica uma única conta e cada entidade pode ter vários responsáveis. A senha inicial do responsável aparece após o vínculo e deve ser entregue por canal privado.

Para executar com Docker Compose, na raiz:

```powershell
docker compose up -d --build
docker compose exec portal npm run admin -- administrador@example.org
```

O Compose publica apenas em loopback. Para um piloto externo, configure HTTPS, cookies seguros (retire `COOKIE_SECURE=false`), limite de requisições no proxy e valide a regra de divulgação municipal antes de expor o serviço.

## Operação e persistência

- O administrador cadastra entidades e responsáveis pelo painel. No painel, o responsável salva o rascunho, baixa o PDF para revisão e confirma a divulgação. A nota é entregue como download.
- Em **Novo lançamento**, use **Importar NF-e** para ler um XML modelo 55. Após a prévia, o emitente, número e emissão podem preencher o formulário. O total do XML serve para conferência. Complete o período, a parcela custeada com recursos públicos, a descrição e o PDF. O XML é lido localmente no navegador.
- O mês de referência é declarado no lançamento e pode diferir da emissão. Na retirada, a justificativa é gravada e o PDF volta a ter acesso restrito à entidade.
- O SQLite guarda dados, PDFs e auditoria juntos. O caminho padrão é `database/portal.sqlite` na raiz do projeto. No Compose, o volume `portal-data` mantém o mesmo conjunto de dados.
- Para backup com a aplicação em funcionamento, use o comando abaixo e guarde o arquivo fora do volume, com acesso restrito. O backup contém documentos e dados de autenticação.

```powershell
docker compose exec portal node -e "const {DatabaseSync,backup}=require('node:sqlite'); backup(new DatabaseSync(process.env.DATA_FILE),'/tmp/portal-backup.sqlite').catch(error=>{console.error(error.message);process.exitCode=1})"
docker compose cp portal:/tmp/portal-backup.sqlite ./portal-backup.sqlite
docker compose exec portal rm -f /tmp/portal-backup.sqlite
```

Para restaurar, valide a cópia, guarde um backup do estado atual e pare os processos que escrevem no banco. Restaure para um diretório ou volume limpo, usando o nome `portal.sqlite` e com permissão de escrita para o usuário da aplicação. Suba a instância e confira login, consultas e downloads antes de colocá-la em uso. Evite copiar o arquivo principal enquanto o SQLite estiver em uso. O banco usa modo WAL: nunca copie só `portal.sqlite` com a aplicação ligada, pois parte dos dados fica em `portal.sqlite-wal`. Use o comando de backup acima.

SQLite é adequado ao piloto com uma instância e baixa concorrência de escrita. Para produção com gravações simultâneas ou múltiplas réplicas, prefira PostgreSQL pela concorrência e pelas opções de operação e backup.

## Verificação

```powershell
cd sistema
npm run lint
npm run types
npm run build
npx playwright install chromium
npm test
```

O teste de navegador usa um banco temporário, em outra porta. A versão atual inclui publicação direta e retirada. Envio automático de convites, revogação, correção com versões e a política municipal de divulgação de dados e PDFs são marcos seguintes. A validação de PDF nesta versão verifica tamanho e marcadores do formato, com revisão humana antes de publicar.
