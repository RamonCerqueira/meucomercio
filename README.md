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

Cadastre fornecedores e produtos com saldo e custo iniciais. Em Estoque, Entrada calcula o novo custo médio ponderado. Perda registra a baixa com motivo e Inventário define o saldo físico contado. No PDV, digite o código e pressione Enter. F2 abre o PDV e F4 abre a confirmação. O sistema registra a forma de pagamento, sem processar transferências nem emitir documento fiscal.

Em Clientes, informe o limite para venda fiado. O PDV permite combinar fiado com pagamento imediato. Registre as baixas parciais na caderneta ou no financeiro. O comprovante de uma venda permite estorno integral enquanto ela não tiver baixas. O estorno devolve o estoque e lança valores negativos. Faça o reembolso pelo meio de pagamento original.

O período do resumo usa o horário de São Paulo. Lucro bruto desconta o custo dos itens vendidos. O resultado estimado também desconta as despesas lançadas e baixas de contas a pagar. Evite registrar a mesma despesa duas vezes. Abertura registra o fundo inicial antes da primeira venda. O fechamento compara o dinheiro contado com os movimentos em espécie desde o fechamento anterior, incluindo sangrias e suprimentos. Retire o saldo após a conferência.

Para verificar o login e as doze telas em duas larguras, execute `node --env-file=.env tests/screens.mjs` com Chrome instalado e o aplicativo em http://127.0.0.1:4311. Use STORE_URL para mudar o endereço. As capturas ficam em dist e podem conter dados reais.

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

Antes de operar com dados reais, configure backups e teste restauração. O histórico completo é carregado a cada consulta. Esta versão exige conexão e usa senha compartilhada. Nome da loja e tema são preferências locais do navegador. O consultor usa regras simples. Ainda faltam permissões por usuário, isolamento por empresa, sincronização offline, devolução parcial, conciliação bancária, emissão fiscal, integração com WhatsApp e importação de XML.
