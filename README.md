# Gestão · Ritmálya Aromas

Sistema web de gestão para uma saboaria artesanal, com foco em **controle financeiro e estoque**: quanto entrou, quanto saiu, quanto sobrou de lucro e o que está acabando.

Roda **localmente** ou hospedado (por exemplo, no Render com um MySQL na nuvem, como o TiDB Cloud). Também abre pelo celular.

![Demonstração do sistema: Início, nova venda com pagamento dividido, lista de vendas e uso no celular](docs/gestao-ritmalya-demo.gif)

▶️ **[Assista ao vídeo completo (2min39)](docs/gestao-ritmalya-demo.mp4)** com todas as telas e funcionalidades. Gravado com dados fictícios.

## Telas

O menu lateral é **fixo** (não rola junto com a página), mostra o nome de quem está logada e a versão do sistema, abre expandido, recolhe para só ícones no computador e vira uma gaveta no celular.

- **Início:** boas-vindas com a logo, atalhos (nova venda, registrar compra, ver estoque), receita, lucro/prejuízo, despesas e compras de matéria-prima do mês, gráfico da receita dos últimos 6 meses, alerta de embalagens acabando, mais vendidos do mês e últimas vendas.
- **Estoque**, em três abas:
  - **Produtos:** nome, preço de venda e custo **opcional** (digitado direto, sem receita). Não há quantidade em estoque: os sabonetes são feitos por encomenda. A margem aparece quando o custo foi informado.
  - **Matérias-primas:** lista de compras (Data, Item, Quantidade, Valor pago).
  - **Embalagens:** sacolinhas, adesivos etc., com estoque e custo por unidade. Cada compra vira uma **despesa** do mês.
- **Vendas:** números do mês (receita, custo, despesas, lucro), nova venda com **vários produtos** (pesquise e toque em cada um; quantidade e valor unitário editáveis), **nome do cliente** e **forma de pagamento** (Pix, Dinheiro, Cartão ou Outro), ambos opcionais, data, embalagens usadas, últimas vendas e despesas do mês.
  - **Pagamento dividido:** toque em mais de uma forma (ex.: Dinheiro e Pix) e informe quanto foi pago em cada uma. Pode deixar **uma** em branco: ela recebe o que falta. A soma precisa bater com o total da venda. Na lista aparece, por exemplo, `Dinheiro R$ 20,00 + Pix R$ 13,00`.
  - **Últimas vendas:** com mais de 10 vendas, a lista mostra só as 10 mais recentes; o botão **Ver todas** abre o resto e **Recolher** fecha de novo.

Todas as listas têm **Editar** e **Excluir** e uma **barra de pesquisa** (produtos, compras, embalagens, vendas e despesas). A pesquisa ignora maiúsculas e acentos e aceita várias palavras: `mariana pix` acha as vendas da Mariana pagas no Pix. Na **Nova venda**, a pesquisa filtra os produtos; apertar **Enter** adiciona o primeiro encontrado. A lista de vendas traz as 50 mais recentes, e a pesquisa procura nelas. Ao editar ou excluir uma venda, as embalagens usadas voltam ao estoque.

## Como o sistema calcula

- **Lucro do mês** = receita das vendas − custo dos produtos vendidos − despesas do mês. Produto **sem custo informado** entra com custo zero, então o lucro fica maior que o real: o painel avisa (“inclui N vendas sem custo informado”) e a venda mostra a etiqueta “sem custo”.
- **Custo** de cada venda é gravado no dia: mudar o custo do produto depois não altera o lucro das vendas antigas.
- **Embalagem numa venda:** cada embalagem escolhida gasta 1 unidade por venda.
- **Compra de embalagem:** cadastrar uma embalagem nova ou com nome já existente soma ao estoque (custo médio ponderado) e lança a despesa. Editar a quantidade na lista não lança despesa.
- **Estoque baixo:** só embalagens, com 15 unidades ou menos.

## Tecnologias

Node.js + Express, MySQL (`mysql2`), `jsonwebtoken` (sessão), `bcryptjs` (senhas), `dotenv`. Front-end em HTML, CSS e JavaScript puros.

## Estrutura de pastas

```
ritmalya-gestao/
├── assets/img/logo.png
├── middleware/   auth.js (login), fail.js (transações), cleanup.js (itens escondidos)
├── public/       index.html, login.html, css/styles.css, js/ (api.js, app.js, modules.js)
├── routes/       auth, dashboard, products, materials, purchases, packaging, expenses, sales
├── scripts/      schema.sql, migrate.js, init-db.js
├── db.js, server.js, package.json, .env.example
```

## Como rodar

Requisitos: Node.js 18+ e MySQL (ou MariaDB) rodando.

```bash
npm install
cp .env.example .env     # no Windows: copy .env.example .env  (edite com sua senha do MySQL)
npm run db:init          # cria o banco, as tabelas e a conta inicial
npm run dev              # http://localhost:3000
```

| Variável do `.env` | Para que serve |
|---|---|
| `PORT` | Porta (padrão `3000`) |
| `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Acesso ao MySQL (banco padrão `ritmalya_gestao`) |
| `JWT_SECRET` | Frase longa e secreta. **Troque por uma só sua** |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Conta criada pelo `npm run db:init`. O nome aparece no menu |
| `REPORTS_API_KEY` | Opcional. Chave longa e secreta que libera o relatório mensal para automações (ex.: n8n). Sem ela, o relatório fica desativado |

O `.env` não vai para o GitHub (está no `.gitignore`).

## Relatório mensal (para automações)

`GET /api/reports/monthly?month=AAAA-MM` devolve o fechamento do mês em JSON. Sem `month`, traz o **mês anterior** (ideal para rodar no dia 1º). Não usa o login das telas: envie a chave do `.env` no header `X-Api-Key`.

```bash
curl -H "X-Api-Key: SUA_CHAVE" "https://seu-servidor/api/reports/monthly?month=2026-11"
```

Traz: receita, custo, despesas, lucro, nº de vendas e ticket médio, comparados com o mês anterior (`variacao_pct`); vendas por produto e produtos sem venda; formas de pagamento (uma venda paga em Dinheiro + Pix soma a parte de cada forma no valor dela e conta como 1 venda em cada); os 10 clientes que mais compraram; despesas e compras de matéria-prima do mês; embalagens com estoque baixo (situação de agora, não do fim do mês); e quantas vendas ficaram sem custo informado (`vendas_sem_custo`, `receita_sem_custo`).

No n8n: nó **HTTP Request** (GET, header `X-Api-Key`). No Render gratuito o servidor pode estar dormindo: aumente o timeout e ative *Retry On Fail*.

## Atualizando de uma versão antiga

1. Pare o servidor e extraia os arquivos novos por cima (guarde o seu `.env`).
2. Rode `npm run db:init` (opcional) e `npm run dev`.

O banco é **migrado sozinho** na inicialização do servidor, sem apagar nada. Da versão 1.x para a 2.0:

- o custo que cada sabonete tinha pela receita vira o custo digitado;
- as compras ganham a unidade do item;
- vendas, compras e estoque de sabonetes são preservados;
- as tabelas antigas de receitas e produções ficam no banco, mas não são mais usadas pelas telas.

### Da 2.0 para a 2.1

- o custo do produto passa a ser opcional (`products.cost` e `sale_items.unit_cost` aceitam vazio); nada é apagado e os custos já cadastrados continuam como estão;
- o campo de quantidade dos produtos sai da tela e as vendas deixam de exigir estoque de produto (a coluna `products.stock` continua no banco, sem uso);
- vendas antigas com vários itens agora também podem ser editadas.

### Da 2.1 para a 2.2

- nova tabela `sale_payments` (venda, forma, valor), criada sozinha ao iniciar o servidor: guarda cada forma de pagamento de uma venda com o valor pago nela;
- `sales.payment_method` continua sendo gravado, com o resumo das formas (ex.: `Dinheiro + Pix`); vendas antigas não precisam de ajuste e aparecem com a forma de pagamento que já tinham;
- a API de vendas aceita `payments: [{ "method": "Dinheiro", "amount": 20 }, { "method": "Pix", "amount": 13 }]` (o antigo `payment_method` com uma forma só continua funcionando) e devolve `payments` em cada venda.

A migração é só de acréscimo: a versão anterior continua funcionando com o banco migrado, o que permite atualizar um site no ar sem tirá-lo do ar.

## Banco na nuvem (TiDB Cloud) e hospedagem

O `.env` aceita `DB_PORT` (o TiDB usa `4000`) e `DB_SSL`. Para endereços `*.tidbcloud.com` a conexão segura (SSL) liga sozinha; para outros bancos, use `DB_SSL=true`. No Render, informe as mesmas variáveis do `.env` em *Environment* e configure o *Health Check Path* como `/api/version`. Faça um backup do banco antes de cada atualização.

## Usando pelo celular

Celular e computador no mesmo Wi-Fi; no celular abra `http://IP-DO-COMPUTADOR:3000` (Windows: `ipconfig`, campo "Endereço IPv4"). Permita o Node.js no firewall, se perguntar. O computador precisa estar ligado com o servidor rodando.

## Banco de dados

| Tabela | Conteúdo |
|---|---|
| `users` | Contas de acesso |
| `products` | Produtos: preço e **custo** (opcional) |
| `raw_materials`, `purchases`, `purchase_items` | Matérias-primas: nomes e compras (data, quantidade, unidade, valor pago) |
| `packaging`, `sale_packaging` | Embalagens e quais foram usadas em cada venda |
| `sales`, `sale_items` | Vendas, com preço e custo gravados no dia |
| `sale_payments` | Formas de pagamento de cada venda e quanto foi pago em cada uma |
| `expenses` | Despesas (as compras de embalagem entram aqui) |
| `product_recipes`, `productions`, `production_items`, `suppliers` | Da versão 1.x; mantidas, sem tela |

Itens com histórico (um sabonete já vendido, uma embalagem já usada) não podem ser apagados de verdade. Ao excluir, o sistema **esconde** o item e muda o nome dele para algo como `Lavanda (excluído #3)`, liberando o nome para novo cadastro. Quando o último registro do histórico some, o item escondido é apagado de verdade.

## API

Tudo exige `Authorization: Bearer <token>`, exceto `POST /api/auth/login` e `GET /api/version`.

| Rota | Métodos |
|---|---|
| `/api/dashboard` | `GET` |
| `/api/products` | `GET`, `POST`, `PUT /:id`, `DELETE /:id` |
| `/api/purchases` | `GET`, `POST`, `PUT /:id`, `DELETE /:id` |
| `/api/packaging` | `GET`, `POST` (compra), `PUT /:id`, `DELETE /:id` |
| `/api/expenses` | `GET`, `PUT /:id`, `DELETE /:id` |
| `/api/sales` | `GET`, `POST`, `PUT /:id`, `DELETE /:id` |
| `/api/materials` | `GET` (nomes e unidades já usados) |

## Segurança

Troque o `JWT_SECRET` e a senha da conta inicial. O servidor aceita conexões da rede local, protegidas pelo login. Faça cópias de segurança do banco (por exemplo, com `mysqldump`).

## Problemas comuns

A tela confere sozinha se o servidor está na mesma versão (mostrada no rodapé do menu, ex.: `versão 2.2.0`). Se forem diferentes, aparece um aviso vermelho no topo. Ao publicar mudanças, mantenha iguais a `version` do `package.json` e a constante `FRONT_VERSION` em `public/js/app.js`.

| Sintoma | Causa provável |
|---|---|
| Aviso vermelho de versão, `404` em `/api/...` ou telas vazias | Arquivos desatualizados (principalmente `server.js` e `routes/`) ou servidor não reiniciado |
| `EADDRINUSE` | Outro Node já usa a porta 3000. Feche os outros terminais |
| `Access denied for user` | Usuário ou senha do MySQL errados no `.env` |
| `Cannot find module` | Falta `npm install` |

## Próximos passos

- [ ] Lançar uma despesa avulsa (impressão, taxas) direto pela tela
- [ ] Meta de vendas do mês no Início
- [ ] Lucro por sabonete e despesas por categoria
- [ ] Alterar senha e criar outros usuários pela tela
- [ ] Instalar como aplicativo no celular (PWA)
