# Meu Comércio

PDV multiempresa, em reais, com Next.js, NestJS e PostgreSQL. Valores monetários são inteiros em centavos. A venda guarda o custo e o preço vigentes no momento da gravação.

## Desenvolvimento

Use Node 24 e pnpm. Crie .env a partir de .env.example apenas em ambientes novos. STORE_PASSWORD inicializa a senha da loja meucomercio uma única vez. Alterar o arquivo depois não atualiza a senha do banco. Nunca versionar esse arquivo.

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

## Lojas e equipe

Abra a loja pelo código e senha compartilhada. Apenas o proprietário deve fazer o primeiro acesso. Cadastre nome e senha pessoal antes de distribuir a senha da loja. A etapa de seleção de usuário expira após cinco minutos. A sessão pessoal dura 12 horas. Sair encerra as duas etapas.

Em Configurações, o administrador cadastra operadores, redefine senhas, altera o nome da loja e ativa ou desativa acessos. O plano Profissional começa com cinco pessoas ativas incluindo o administrador. O preço de referência é R$ 59,90 mensais por loja, sem cobrança automática. Operadores acessam todo o conteúdo operacional, inclusive finanças e estornos.

Para criar outra loja, use o terminal de administração no servidor com o .env da aplicação. Disponibilize NEW_STORE_PASSWORD apenas no ambiente do processo com uma senha exclusiva. Execute `pnpm exec tsx api/provision.ts codigo-da-loja "Nome da loja"`. O código deve conter de 3 a 40 letras minúsculas, números ou hífens. Apague a variável de ambiente ao concluir. Não há cadastro público.

A API define a loja pela sessão e ativa o contexto SQL dentro de cada transação. O usuário PostgreSQL não pode ser superusuário nem ter BYPASSRLS. O teste de integração verifica a política e a reserva concorrente de vagas. Backups precisam ser executados por uma conta de manutenção capaz de ler todas as linhas. Valide por loja em uma restauração isolada.

## Operação

Cadastre fornecedores e produtos com saldo e custo iniciais. Em Estoque, Entrada calcula o novo custo médio ponderado. Perda registra a baixa com motivo e Inventário define o saldo físico contado. No PDV, digite o código e pressione Enter. F2 abre o PDV e F4 abre a confirmação. O sistema registra a forma de pagamento, sem processar transferências nem emitir documento fiscal.

Em Clientes, informe o limite para venda fiado. O PDV permite combinar fiado com pagamento imediato. Registre as baixas parciais na caderneta ou no financeiro. O comprovante de uma venda permite estorno integral enquanto ela não tiver baixas. O estorno devolve o estoque e lança valores negativos. Faça o reembolso pelo meio de pagamento original.

O período do resumo usa o horário de São Paulo. Lucro bruto desconta o custo dos itens vendidos. O resultado estimado também desconta as despesas lançadas e baixas de contas a pagar. Evite registrar a mesma despesa duas vezes. Abertura registra o fundo inicial antes da primeira venda. O fechamento compara o dinheiro contado com os movimentos em espécie desde o fechamento anterior, incluindo sangrias e suprimentos. Retire o saldo após a conferência.

Com Chrome instalado e web em http://127.0.0.1:4311, execute `node --env-file=.env tests/screens.mjs` para verificar a abertura sem criar usuários. Após compilar a API, `node --env-file=.env tests/isolated.mjs` testa o cadastro inicial e a equipe com um schema temporário e porta 14312. As capturas em dist podem conter dados reais.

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

Antes de operar com dados reais, configure backups e teste restauração. O histórico completo é carregado a cada consulta. Esta versão exige conexão. O tema é local e o nome da loja é compartilhado. O consultor usa regras simples. Ainda faltam permissões granulares, sincronização offline, devolução parcial, conciliação, emissão fiscal, integração com WhatsApp e importação XML.
