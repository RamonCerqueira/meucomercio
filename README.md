# Meu Comércio

PDV multiempresa, em reais, com Next.js, NestJS e PostgreSQL. Valores monetários são inteiros em centavos. A venda guarda o custo e o preço vigentes no momento da gravação.

## Desenvolvimento

Use Node 24 e pnpm. Crie .env a partir de .env.example apenas em ambientes novos. Nunca versione esse arquivo. A sincronização do portal usa PORTAL_SYNC_KEY somente em produção.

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

Abra a loja em https://meucomercio.genioplay.com.br com o CPF ou CNPJ do contratante e a senha da loja. Apenas o proprietário deve fazer o primeiro acesso. Cadastre nome e senha pessoal antes de distribuir a senha da loja. A etapa de seleção de usuário expira após cinco minutos. A sessão pessoal dura 12 horas. Sair encerra as duas etapas.

Em Configurações, o administrador cadastra operadores, redefine senhas, altera o nome da loja e ativa ou desativa acessos. O plano Profissional começa com cinco pessoas ativas incluindo o administrador. O preço de referência é R$ 59,90 mensais por loja, sem cobrança automática. O perfil Somente PDV é o padrão para novos operadores. Permite consultar produtos e realizar vendas sem desconto e sem fiado. O perfil Operador completo pode acessar finanças e estornos. Mudar de perfil encerra a sessão do operador. Acessos existentes foram preservados.

Para criar uma loja, acesse https://portal.genioplay.com.br/admin/subscriptions com o perfil Super Admin. Escolha Meu Comércio, clique em Nova loja, defina o plano e depois gere a senha inicial. A senha aparece apenas uma vez. Aguarde a sincronização, normalmente em até um minuto. O estoque e as vendas ficam no banco da loja. Recebimentos das assinaturas são registrados separadamente no portal após confirmação manual do Pix. A data de vencimento inclui o dia indicado. Após a tolerância, o sistema suspende o acesso, inclusive de sessões existentes, na próxima consulta ou operação.

A API define a loja pela sessão e ativa o contexto SQL dentro de cada transação. O usuário PostgreSQL não pode ser superusuário nem ter BYPASSRLS. O teste de integração verifica a política e a reserva concorrente de vagas. Backups precisam ser executados por uma conta de manutenção capaz de ler todas as linhas. Valide por loja em uma restauração isolada.

## Operação

Ao perder a confirmação de um lançamento, reenvie os mesmos dados sem fechar a janela. A API devolve o lançamento anterior quando recebe a mesma chave e os mesmos dados do mesmo operador. Se recarregar a página ou trocar de terminal, confira o histórico com um operador completo antes de registrar novamente. Esta proteção não permite vendas offline. Veja a [avaliação e as prioridades](docs/AVALIACAO.md).

Cadastre fornecedores e produtos com saldo e custo iniciais. Em Estoque, Entrada calcula o novo custo médio ponderado. Perda registra a baixa com motivo e Inventário define o saldo físico contado. No PDV, digite o código e pressione Enter. F2 abre o PDV e F4 abre a confirmação. O sistema registra a forma de pagamento, sem processar transferências nem emitir documento fiscal.

Em Clientes, informe o limite para venda fiado. O PDV permite combinar fiado com pagamento imediato. Registre as baixas parciais na caderneta ou no financeiro. O comprovante de uma venda permite estorno integral enquanto ela não tiver baixas. O estorno devolve o estoque e lança valores negativos. Faça o reembolso pelo meio de pagamento original.

O período do resumo usa o horário de São Paulo. Lucro bruto desconta o custo dos itens vendidos. O resultado estimado também desconta as despesas lançadas e baixas de contas a pagar. Evite registrar a mesma despesa duas vezes. Abertura registra o fundo inicial antes da primeira venda. O fechamento compara o dinheiro contado com os movimentos em espécie desde o fechamento anterior, incluindo sangrias e suprimentos. Retire o saldo após a conferência.

Com o Chrome instalado e a aplicação em http://127.0.0.1:4311, compile a API e execute `node --env-file=.env tests/isolated.mjs` para testar o primeiro acesso e o PDV em um schema temporário. A API de teste usa a porta 14312. As capturas ficam em dist.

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

Antes de operar com dados reais, configure backups e teste restauração. No painel de gestão, o histórico completo ainda é carregado a cada consulta. O perfil Somente PDV recebe apenas o catálogo sem custos e os próprios dados de acesso. Esta versão exige conexão. O tema é local e o nome da loja é compartilhado. O consultor usa regras simples. Ainda faltam permissões granulares, sincronização offline, devolução parcial, conciliação, emissão fiscal, integração com WhatsApp e importação XML.
