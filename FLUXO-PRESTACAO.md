# Prestação mensal de contas de convênio

## Fluxo

1. Na Administração geral, localize a entidade e vincule a conta de pessoa jurídica pelo CNPJ. O Tramita confirma o cadastro ativo e devolve o identificador da conta. O Contas guarda o vínculo, sem armazenar a senha da entidade.
2. Em **Painel → Prestações de contas**, o responsável abre o exercício e inicia uma prestação escolhendo a competência inicial e informando o objeto e, quando houver, o número do convênio. Cada exercício tem uma prestação em aberto por vez. As emissões das notas do exercício definem as competências e estendem o período em aberto. Novembro e dezembro podem ser enviados juntos em janeiro.
3. O painel reúne os lançamentos dessa entidade, exercício e intervalo, inclusive os publicados antes da implantação. Cada despesa precisa estar publicada e ter seu próprio comprovante bancário em PDF. A publicação da nota fiscal segue pelo painel de lançamentos.
4. O responsável pode anexar um PDF complementar. A orientação atual no Tramita relaciona documentos como lei, termo, planos, empenho, ata e estatuto, extrato, demonstrativos e declarações. O sistema reaproveita o link do ato, o valor anual do repasse e as despesas cadastradas. O responsável confere e complementa o conjunto conforme as exigências do convênio antes de autorizar o envio.
5. Ao confirmar **Encerrar e protocolar**, o sistema registra o responsável, bloqueia alterações nos lançamentos da competência e congela os dados usados na prestação. A fila grava o ofício gerado, com uma introdução redigida pelo `qwen3:8b` e os dados financeiros preenchidos pelo sistema. O ofício identifica o responsável pelo envio.
6. O Tramita recebe o ZIP no serviço **PRESTACAO DE CONTAS DE CONVENIO**, em nome da conta de pessoa jurídica vinculada. O pacote contém ofício, relação de despesas, notas, comprovantes e eventual complemento. O Tramita atribui o protocolo e mantém o processo restrito. O Contas exibe o número no painel.
7. O responsável encerra o exercício depois que todas as prestações abertas e todos os meses com despesas ativas constarem como protocolados ou entregues à Prefeitura. O histórico de entregas externas fica fechado para consulta. O responsável pode abrir outro exercício mesmo com o anterior aberto.

Os comprovantes bancários, o ofício e o complemento são acessíveis no Contas somente à entidade autenticada. O portal público continua usando os arquivos das despesas publicadas. A inclusão de comprovantes no protocolo não interfere na publicação.

## Ativação

- Configure `ACCOUNTING_CONTAS_ORGAO` no Tramita com o domínio interno (slug) do órgão. Use o mesmo segredo aleatório de pelo menos 32 caracteres em `ACCOUNTING_TRAMITA_SECRET` nos dois projetos.
- No Contas, configure `ACCOUNTING_TRAMITA_URL` com a origem da API do Tramita e `ACCOUNTING_OLLAMA_URL` com a origem do Ollama municipal. Use `ACCOUNTING_OLLAMA_MODEL=qwen3:8b`. O Contas envia ao Ollama somente a competência para redigir a introdução.
- O serviço publicado do Tramita deve aceitar o documento ZIP para “Prestação de contas”. O limite atual no Contas é de 5 MB por PDF enviado e 18 MB para a soma dos documentos da prestação. Verifique também o limite de anexo e a conectividade entre os containers.
- A entrega roda em segundo plano no Node do Contas. Em falhas, a fila preserva o conteúdo e tenta novamente após cinco minutos, até oito vezes. O responsável pode reativar tentativas esgotadas. O Tramita registra a chave de idempotência na mesma transação do protocolo. Respostas perdidas e reenvios do mesmo pacote devolvem o número já registrado.
- Faça backup consistente do SQLite antes da migration `012.sql` e mantenha o volume existente. Confirme a saúde dos serviços após atualizar. Em rollback, preserve o volume e a trilha de protocolos já criados. Não restaure uma cópia antiga sem reconciliar protocolos emitidos desde o backup.
