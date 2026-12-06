# Gestão · Ritmálya Aromas

Sistema web de gestão para uma saboaria artesanal. Controla **matérias-primas, compras, produtos com receita, produção e vendas**, e mostra no resumo quanto foi investido, a receita e o lucro (ou prejuízo) do mês.

Foi pensado para rodar **localmente**, no computador de quem administra o negócio, sem precisar de hospedagem. Também dá para abrir pelo celular, na mesma rede Wi-Fi.

## Funcionalidades

- **Login** com e-mail e senha (senha criptografada, sessão com JWT).
- **Resumo** com total investido, vendas, receita e lucro/prejuízo do mês, valor das matérias-primas em estoque, sabonetes prontos em estoque e aviso de estoque baixo.
- **Matérias-primas:** cadastro com unidade (g, kg, ml, l, un) e estoque mínimo, controle de estoque e custo médio por unidade.
- **Compras:** cada compra entra no estoque e atualiza o custo médio do insumo.
- **Produtos com receita:** a receita diz quanto de cada insumo vai em 1 unidade; o custo do sabonete é calculado sozinho a partir do custo médio dos insumos. A tela mostra custo, preço, margem e estoque.
- **Produção:** registrar uma fornada desconta os insumos da receita e soma nos sabonetes prontos. Se faltar algum insumo, avisa qual e quanto.
- **Vendas:** uma venda pode ter vários produtos, com valor unitário editável (promoções). Baixa o estoque e grava o custo do dia em cada item, para o lucro antigo não mudar quando o preço do insumo mudar.
- **Editar e excluir em todas as tabelas.** Ao editar ou excluir uma compra, produção ou venda, o estoque é refeito corretamente. Quando isso deixaria o estoque negativo, o sistema bloqueia e explica o motivo.
- **Menu lateral** com ícones: abre expandido, recolhe para só ícones no computador e vira uma gaveta no celular.
- **Funciona no celular** (layout responsivo).

## Tecnologias

- [Node.js](https://nodejs.org/) + [Express](https://expressjs.com/)
- [MySQL](https://www.mysql.com/) (driver `mysql2`)
- `jsonwebtoken` (sessão), `bcryptjs` (senhas), `dotenv` (configuração)
- Front-end em HTML, CSS e JavaScript puros (sem framework)

## Estrutura de pastas

```
ritmalya-gestao/
├── assets/
│   └── img/logo.png          # logo da Ritmálya
├── middleware/
│   ├── auth.js               # verifica o login (JWT)
│   └── fail.js               # erros esperados e transações
├── public/                   # o que o navegador carrega
│   ├── index.html            # sistema (menu + telas)
│   ├── login.html
│   ├── css/styles.css
│   └── js/
│       ├── api.js            # chamadas à API e utilidades
│       ├── app.js            # menu lateral, resumo
│       └── modules.js        # matérias-primas, compras, produtos, produção, vendas
├── routes/                   # API
│   ├── auth.js
│   ├── dashboard.js
│   ├── materials.js
│   ├── purchases.js
│   ├── products.js
│   ├── productions.js
│   └── sales.js
├── scripts/
│   ├── schema.sql            # tabelas do banco
│   └── init-db.js            # cria o banco e a conta inicial
├── db.js                     # conexão com o MySQL
├── server.js
├── package.json
└── .env.example
```

## Como rodar

### Requisitos

- [Node.js](https://nodejs.org/) 18 ou mais novo
- MySQL (ou MariaDB) instalado e rodando

### Passo a passo

```bash
# 1. instalar as dependências
npm install

# 2. criar o arquivo de configuração (no Windows: copy .env.example .env)
cp .env.example .env
# edite o .env com a senha do seu MySQL e os dados da conta inicial

# 3. criar o banco, as tabelas e a conta da administradora
npm run db:init

# 4. iniciar o servidor
npm run dev
```

Abra **http://localhost:3000** e entre com o e-mail e a senha definidos no `.env`.

### Configuração (`.env`)

| Variável | Para que serve |
|---|---|
| `PORT` | Porta do servidor (padrão `3000`) |
| `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Acesso ao MySQL (o banco padrão é `ritmalya_gestao`) |
| `JWT_SECRET` | Frase longa e secreta usada para assinar o login. **Troque por uma só sua** |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Conta criada pelo `npm run db:init` |

O `.env` não vai para o GitHub (já está no `.gitignore`). Nunca publique senhas.

### Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Inicia o servidor e reinicia sozinho ao salvar arquivos |
| `npm start` | Inicia o servidor |
| `npm run db:init` | Cria o banco, as tabelas e a conta inicial. É seguro rodar de novo: não apaga dados e só cria o que falta |

### Atualizando uma versão antiga

1. Substitua os arquivos pelos novos (guarde o seu `.env`).
2. Rode `npm run db:init` uma vez. Ele cria tabelas novas, se houver, e também limpa itens escondidos de versões antigas (libera os nomes e apaga os que já não têm histórico). Não apaga dados em uso.
3. Reinicie o servidor.

## Usando pelo celular

O servidor roda no computador, e o celular acessa pela rede local:

1. Celular e computador no **mesmo Wi-Fi**.
2. Descubra o IP do computador (Windows: `ipconfig`, campo "Endereço IPv4").
3. No celular, abra `http://IP-DO-COMPUTADOR:3000`, por exemplo `http://192.168.0.15:3000`.
4. Se o Windows perguntar, permita o Node.js na rede.

O computador precisa estar ligado, com o servidor rodando. Fora de casa o sistema não abre, porque não é hospedado.

## Como o sistema calcula

- **Custo médio de um insumo:** a cada compra, `(valor em estoque + valor da compra) ÷ novo estoque`.
- **Custo de um sabonete:** soma de `quantidade na receita × custo médio` de cada insumo.
- **Produção:** gasta `quantidade da receita × unidades produzidas` de cada insumo e soma as unidades nos produtos prontos.
- **Venda:** baixa o estoque do produto e grava o custo unitário do dia no item.
- **Resumo do mês:**
  - *Total investido* = compras de matéria-prima + lançamentos do tipo investimento.
  - *Lucro* = receita − custo dos produtos vendidos − despesas do mês.

Se uma produção ou compra for editada ou excluída, os insumos e os sabonetes voltam ao estoque. O sistema não deixa isso acontecer se algo já foi vendido ou usado. Nesse caso, apague ou ajuste primeiro as vendas.

## Banco de dados

| Tabela | Conteúdo |
|---|---|
| `users` | Contas de acesso |
| `raw_materials` | Matérias-primas: unidade, estoque, mínimo e custo médio |
| `purchases`, `purchase_items` | Compras de matérias-primas |
| `products` | Produtos: preço de venda e estoque |
| `product_recipes` | Receita (insumos e quantidades por unidade) |
| `productions`, `production_items` | Fornadas e o que foi gasto em cada uma |
| `sales`, `sale_items` | Vendas, itens, preço e custo gravados no dia |
| `suppliers` | Fornecedores (tabela pronta, sem tela ainda) |
| `expenses` | Investimentos e despesas (tabela pronta, sem tela ainda) |

As tabelas são relacionadas por chaves estrangeiras. Por isso, um item com histórico (uma matéria-prima já comprada, um produto já vendido) **não pode ser apagado de verdade**, senão as compras, produções e vendas antigas ficariam sem referência. Nesse caso o sistema:

1. **esconde** o item da lista (`active = 0`) e muda o nome dele para algo como `Base (excluído #3)`, o que **libera o nome** para ser cadastrado de novo;
2. mantém o histórico intacto, mostrando o nome marcado;
3. **apaga de verdade** o item escondido quando o último registro do histórico dele é excluído.

Itens sem nenhum histórico são apagados direto.

## API

Todas as rotas, exceto o login, exigem o cabeçalho `Authorization: Bearer <token>`.

| Rota | Métodos |
|---|---|
| `/api/auth/login`, `/api/auth/me` | `POST`, `GET` |
| `/api/dashboard` | `GET` |
| `/api/materials` | `GET`, `POST`, `PUT /:id`, `DELETE /:id` |
| `/api/purchases` | `GET`, `POST`, `PUT /:id`, `DELETE /:id` |
| `/api/products` | `GET`, `POST`, `PUT /:id`, `DELETE /:id` |
| `/api/productions` | `GET`, `POST`, `PUT /:id`, `DELETE /:id` |
| `/api/sales` | `GET`, `POST`, `PUT /:id`, `DELETE /:id` |

## Segurança

- Troque o `JWT_SECRET` e a senha da conta inicial antes de usar de verdade.
- O servidor aceita conexões da rede local. Quem estiver no mesmo Wi-Fi consegue abrir a tela de login, e os dados ficam protegidos pelo login.
- Faça cópias de segurança do banco com frequência (por exemplo, com `mysqldump`).

## Problemas comuns

A tela confere sozinha se o servidor está na mesma versão (mostrada no rodapé do menu, ex.: `versão 1.5.0`). Se estiverem diferentes, aparece um aviso vermelho no topo. Ao mudar de versão, atualize a `version` do `package.json` e a constante `FRONT_VERSION` em `public/js/app.js` para o mesmo número.

| Sintoma | Causa provável |
|---|---|
| `404 Not Found` em `/api/products`, `/api/productions` ou `/api/sales` | Arquivos desatualizados (`server.js` ou `routes/`) ou servidor não reiniciado |
| Telas de Produtos, Produção ou Vendas vazias e `NaN` no Resumo | O mesmo: o front-end é novo, mas o servidor é antigo |
| `EADDRINUSE` ou o site mostra outra coisa | Outro processo já está usando a porta 3000. Feche os outros terminais com Node |
| `Access denied for user` | Usuário ou senha do MySQL errados no `.env` |
| `Cannot find module` | Falta rodar `npm install` |

## Próximos passos

- [ ] Tela de despesas e investimentos (moldes, embalagem, taxas)
- [ ] Gráfico de lucro por mês e lucro por produto
- [ ] Alterar senha e criar outros usuários pela tela
- [ ] Tela de fornecedores
- [ ] Instalar como aplicativo no celular (PWA)

## Autoria

Projeto desenvolvido por Vinicius para a saboaria Ritmálya Aromas.