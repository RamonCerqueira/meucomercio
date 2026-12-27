# Meu Comércio

PDV de uma loja, em reais, com Next.js, NestJS e PostgreSQL. Valores monetários são inteiros em centavos. A venda guarda o custo e o preço vigentes no momento da gravação.

## Desenvolvimento

Use Node 24 e pnpm. Crie .env a partir de .env.example apenas em ambientes novos. A senha do balcão está em STORE_PASSWORD. Nunca versionar esse arquivo.

Para acessar o banco da VPS, deixe aberto um túnel com um usuário SSH autorizado.

```sh
ssh -N -L 127.0.0.1:55432:127.0.0.1:5432 usuario@servidor
pnpm install
pnpm exec prisma generate
pnpm exec prisma migrate deploy
pnpm test
pnpm api
# Em outro terminal
pnpm dev
```

Abra http://localhost:3000. O teste usa um schema temporário e requer permissão de criação no banco.

## Operação

Cadastre o produto, inclusive custo unitário e saldo inicial. Em Estoque, Entrada registra compra paga pelo custo cadastrado. Atualize o custo antes da entrada, se necessário. Perda registra a baixa com motivo. No balcão, digite o código e pressione Enter. Confirme a venda apenas após receber. O sistema não processa pagamentos nem emite documento fiscal.

O período do resumo usa o horário de São Paulo. Lucro bruto desconta o custo dos itens vendidos. O fechamento compara o dinheiro contado com vendas em espécie menos despesas e compras em dinheiro desde o fechamento anterior. Retire o saldo após a conferência. Não há fundo de troco inicial.

## VPS sem Docker

Use um usuário de aplicação, clone o repositório e configure um .env privado no servidor com porta PostgreSQL 5432 no loopback. Defina uma senha de loja exclusiva. Não exponha as portas internas.

```sh
git pull --ff-only
pnpm install --frozen-lockfile
pnpm build
pnpm exec prisma migrate deploy
pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save
```

Configure Nginx para encaminhar o domínio a http://127.0.0.1:4311 e emita HTTPS via Certbot antes do acesso. O PM2 ativa cookies seguros. Use uma única instância da API. As sessões em memória expiram em 12 horas e reiniciar a API exige novo login.

Antes de operar com dados reais, configure backups e teste restauração. O histórico completo é carregado a cada consulta. Esta versão exige conexão, usa senha compartilhada e não inclui estornos, contas a prazo nem sincronização offline.
