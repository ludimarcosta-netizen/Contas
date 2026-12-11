# PRD — Portal de transparência das entidades de Chapadão do Céu

## Objetivo

Permitir que entidades que recebem recursos públicos de Chapadão do Céu registrem as despesas custeadas com esses recursos. Qualquer pessoa poderá selecionar uma entidade e consultar os credores e suas notas fiscais por exercício e mês.

## Perfis e acesso

- **Administrador municipal** — cadastra entidades e vincula responsáveis por meio de contas individuais. Pode revogar acessos e consultar o histórico de alterações.
- **Responsável da entidade** — acessa área autenticada e gerencia apenas os credores e lançamentos da própria entidade.
- **Visitante** — consulta entidades, credores, despesas e notas fiscais publicadas sem cadastro.

## Fluxo da entidade

1. Entrar com a conta vinculada à entidade.
2. Selecionar ou cadastrar o credor. Registrar nome ou razão social e, quando necessário para identificação interna, CPF ou CNPJ.
3. Criar a despesa vinculada ao credor. Informar exercício, mês de referência, número e data de emissão da nota fiscal, valor custeado com recursos públicos e descrição breve. Anexar a nota fiscal em PDF.
4. Salvar como rascunho ou pré-visualizar a ficha pública e publicar. Proposta para o MVP: publicação pelo responsável da entidade, com histórico de autoria e data.
5. Corrigir ou retirar publicações mediante justificativa. Preservar versões e documentos anteriores para consulta autorizada.

O documento do lançamento é a nota fiscal. Comprovantes de pagamento ficam fora do MVP.

## Portal público

1. Listar entidades participantes com busca por nome.
2. Na página da entidade, mostrar os credores com despesas publicadas, agrupados por credor, com total e quantidade de lançamentos no recorte selecionado.
3. Filtrar por exercício, mês e nome do credor, com dezembro e janeiro tratados conforme o exercício selecionado. Permitir consultar todos os meses do exercício e limpar os filtros.
4. Ao abrir um credor, exibir suas despesas no mesmo recorte, com descrição, valor custeado, número e data da nota e acesso à versão pública do PDF.
5. Exibir estado vazio quando a combinação de filtros não tiver resultados. Garantir uso em celular e navegação por teclado.

## Regras e dados

- Registros principais: entidade, usuário, vínculo de acesso, credor, despesa, nota fiscal e evento de auditoria.
- O período público usa exercício e mês de referência cadastrados na despesa. A data de emissão da nota é um campo independente. O município define a regra para atribuir o período de referência.
- O valor público corresponde à parcela custeada com o recurso público. Uma nota pode ter valor total superior a essa parcela.
- Validar campos obrigatórios, mês válido, valor positivo e conteúdo e tamanho do PDF no servidor. Sinalizar nota potencialmente duplicada dentro da entidade para conferência.
- Controlar acesso aos registros e arquivos no servidor. A consulta pública retorna apenas campos autorizados e PDFs publicados. CPF e outros dados pessoais que não integram a visualização pública permanecem restritos. O responsável confere o PDF e disponibiliza versão com ocultação quando necessário, conforme regra municipal.
- Vincular a visibilidade do PDF ao estado do lançamento, inclusive no acesso por link direto. Registrar publicação, correção e retirada com autor, data e motivo quando aplicável.

## Critérios de aceite

- Um responsável cadastra um credor, anexa uma nota e publica a despesa sem informar comprovante de pagamento.
- Um visitante navega da lista de entidades até o credor e abre a nota publicada sem login.
- Combinar exercício, mês e credor atualiza tanto os resultados quanto os totais. Uma nota parcialmente custeada soma apenas o valor custeado com recursos públicos.
- Rascunhos, documentos restritos e arquivos retirados ficam inacessíveis por URL pública. Usuários de outra entidade também não conseguem consultá-los nem alterá-los.
- Corrigir um lançamento atualiza a consulta pública e preserva a autoria e as versões no histórico interno.
- O fluxo principal funciona em celular e por teclado. Campos inválidos e arquivos rejeitados apresentam mensagens claras.

## Plano de entrega

1. **Definição operacional** — confirmar responsáveis pelo cadastro, regra do período, campos públicos, política de PDFs e eventual conferência municipal antes da publicação.
2. **Área autenticada** — validar cadastro, vínculo de responsáveis, isolamento entre entidades, cadastro de credores, lançamento, anexo e histórico.
3. **Portal público** — validar navegação por entidade, filtros combinados, totais e acesso aos PDFs.
4. **Piloto** — testar com uma entidade e cenários de nota duplicada, custeio parcial, correção e retirada. Revisar a publicação antes de ampliar o acesso.

Acompanhar adesão das entidades, despesas publicadas por exercício e mês e tempo entre o registro e a publicação. Definir metas após o piloto.

## Decisões para validação do município

- O período de referência acompanha a competência da despesa ou o mês do pagamento?
- A entidade publica diretamente ou passa por conferência municipal?
- É obrigatório vincular cada despesa a um instrumento de repasse, como termo ou convênio?
- Quais dados do credor e da nota fiscal podem ser exibidos e quem confere os documentos antes da publicação?
- O portal terá endereço próprio ou será acessado pelo portal municipal?
