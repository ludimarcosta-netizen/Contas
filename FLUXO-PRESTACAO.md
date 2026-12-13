# Prestação mensal de contas de convênio

## Fluxo

1. Na Administração geral, localize a entidade e vincule a conta de pessoa jurídica pelo CNPJ. O Tramita confirma o cadastro ativo e devolve o identificador da conta. O Contas guarda o vínculo, sem armazenar a senha da entidade.
2. Em **Painel → Prestações de contas**, o responsável abre o exercício e inicia uma prestação escolhendo a competência inicial e informando o objeto e, quando houver, o número do convênio. Cada exercício tem uma prestação em aberto por vez. As emissões das notas do exercício definem as competências e estendem o período em aberto. Novembro e dezembro podem ser enviados juntos em janeiro.
3. O painel reúne os lançamentos dessa entidade, exercício e intervalo, inclusive os publicados antes da implantação. Cada despesa precisa estar publicada e ter seu próprio comprovante bancário em PDF. A publicação da nota fiscal segue pelo painel de lançamentos.
4. O responsável anexa o extrato bancário completo do intervalo, em PDF. A conciliação bancária, a nota de empenho e os demais documentos exigidos para o convênio, quando aplicáveis, podem ser incluídos na documentação complementar.
5. Na Administração geral, informe o CPF no cadastro do responsável para localizar a conta pessoal de identidade conferida no Tramita. O Contas guarda o identificador do vínculo. Em **Preparar para assinar**, o responsável confere os PDFs reunidos e assina no Contas com a senha da conta pessoal no Tramita ou com e-CPF pelo Assinador Serpro.
6. O Tramita carimba somente o ofício e acrescenta a página de verificação. O Contas envia um PDF único com o ofício assinado, a relação de despesas, o extrato, as notas, os comprovantes e a documentação complementar, nessa ordem. O exemplar assinado e os originais ficam incorporados ao PDF. O protocolo usa a conta de pessoa jurídica vinculada e fica restrito. A página pública verifica a assinatura sem disponibilizar o PDF.
7. O responsável encerra o exercício depois que todas as prestações abertas e todos os meses com despesas ativas constarem como protocolados ou entregues à Prefeitura. O histórico de entregas externas fica fechado para consulta. O responsável pode abrir outro exercício mesmo com o anterior aberto.

Os comprovantes bancários, o ofício e o complemento são acessíveis no Contas somente à entidade autenticada. O portal público continua usando os arquivos das despesas publicadas. A inclusão de comprovantes no protocolo não interfere na publicação.

## Ativação

- Configure `ACCOUNTING_CONTAS_ORGAO` no Tramita com o domínio interno (slug) do órgão. Use o mesmo segredo aleatório de pelo menos 32 caracteres em `ACCOUNTING_TRAMITA_SECRET` nos dois projetos.
- Atualize o Tramita antes do Contas. No Contas, configure `ACCOUNTING_TRAMITA_URL` com a origem da API e `ACCOUNTING_TRAMITA_PORTAL_URL` com a origem do portal acessível pelo responsável. Configure também `ACCOUNTING_OLLAMA_URL` com a origem do Ollama municipal. O certificado digital usa a cadeia configurada em `ICP_BRASIL_CADEIA_DIR` no Tramita.
- O serviço publicado do Tramita deve aceitar PDF para “Prestação de contas”. O Contas aceita até 5 MB por comprovante, nota ou PDF complementar, 20 MB para o extrato, 30 MB para a soma dos documentos e 64 MB para o PDF final com originais incorporados.
- A entrega roda em segundo plano no Node do Contas. Em falhas, a fila preserva o conteúdo e tenta novamente após cinco minutos, até oito vezes. O responsável pode reativar tentativas esgotadas. O Tramita registra a chave de idempotência na mesma transação do protocolo. Respostas perdidas e reenvios do mesmo pacote devolvem o número já registrado.
- Faça backup consistente do SQLite antes das migrações e mantenha o volume existente. Confirme a saúde dos serviços após atualizar. Em rollback, preserve o volume e reconcilie os protocolos emitidos desde o backup.
