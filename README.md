# Gestão · Ritmálya Aromas

Sistema web de gestão para uma saboaria artesanal, com foco em **controle financeiro e estoque**: quanto entrou, quanto saiu, quanto sobrou de lucro e o que está acabando.

Roda **localmente**, no computador de quem administra o negócio, sem hospedagem. Também abre pelo celular, na mesma rede Wi-Fi.

## Telas

O menu lateral é **fixo** (não rola junto com a página), mostra o nome de quem está logada e a versão do sistema, abre expandido, recolhe para só ícones no computador e vira uma gaveta no celular.

- **Início:** boas-vindas com a logo, atalhos (nova venda, registrar compra, ver estoque), receita, lucro/prejuízo, despesas e compras de matéria-prima do mês, gráfico da receita dos últimos 6 meses, alertas de estoque baixo, mais vendidos do mês e últimas vendas.
- **Estoque**, em três abas:
  - **Sabonetes prontos:** nome, quantidade, custo (digitado direto, sem receita) e preço de venda. Mostra a margem.
  - **Matérias-primas:** lista de compras (Data, Item, Quantidade, Valor pago).
  - **Embalagens:** sacolinhas, adesivos etc., com estoque e custo por unidade. Cada compra vira uma **despesa** do mês.
- **Vendas:** números do mês (receita, custo, despesas, lucro), nova venda (toque no sabonete, quantidade, valor unitário editável, data, embalagens usadas), últimas vendas e despesas do mês.

Todas as listas têm **Editar** e **Excluir**. Ao editar ou excluir uma venda, sabonetes e embalagens voltam ao estoque.

## Como o sistema calcula

- **Lucro do mês** = receita das vendas − custo dos sabonetes vendidos − despesas do mês.
- **Custo** de cada venda é gravado no dia: mudar o custo do sabonete depois não altera o lucro das vendas antigas.
- **Embalagem numa venda:** cada embalagem escolhida gasta 1 unidade por venda.
- **Compra de embalagem:** cadastrar uma embalagem nova ou com nome já existente soma ao estoque (custo médio ponderado) e lança a despesa. Editar a quantidade na lista não lança despesa.
- **Estoque baixo:** sabonetes com 5 unidades ou menos e embalagens com 15 ou menos.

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

O `.env` não vai para o GitHub (está no `.gitignore`).

## Atualizando de uma versão antiga

1. Pare o servidor e extraia os arquivos novos por cima (guarde o seu `.env`).
2. Rode `npm run db:init` (opcional) e `npm run dev`.

O banco é **migrado sozinho** na inicialização do servidor, sem apagar nada. Da versão 1.x para a 2.0:

- o custo que cada sabonete tinha pela receita vira o custo digitado;
- as compras ganham a unidade do item;
- vendas, compras e estoque de sabonetes são preservados;
- as tabelas antigas de receitas e produções ficam no banco, mas não são mais usadas pelas telas.

Vendas antigas com **vários itens** continuam na lista, mas só podem ser excluídas (para corrigir, exclua e registre de novo).

## Usando pelo celular

Celular e computador no mesmo Wi-Fi; no celular abra `http://IP-DO-COMPUTADOR:3000` (Windows: `ipconfig`, campo "Endereço IPv4"). Permita o Node.js no firewall, se perguntar. O computador precisa estar ligado com o servidor rodando.

## Banco de dados

| Tabela | Conteúdo |
|---|---|
| `users` | Contas de acesso |
| `products` | Sabonetes prontos: preço, **custo** e estoque |
| `raw_materials`, `purchases`, `purchase_items` | Matérias-primas: nomes e compras (data, quantidade, unidade, valor pago) |
| `packaging`, `sale_packaging` | Embalagens e quais foram usadas em cada venda |
| `sales`, `sale_items` | Vendas, com preço e custo gravados no dia |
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

A tela confere sozinha se o servidor está na mesma versão (mostrada no rodapé do menu, ex.: `versão 2.0.0`). Se forem diferentes, aparece um aviso vermelho no topo. Ao publicar mudanças, mantenha iguais a `version` do `package.json` e a constante `FRONT_VERSION` em `public/js/app.js`.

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
