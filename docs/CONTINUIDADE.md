# Continuidade do Meu Comércio

## Rotina do balcão

A instalação usa o menu de instalar aplicativo no Chrome ou Edge em https://meucomercio.genioplay.com.br. A entrada exige rede. Mantenha a sessão aberta. O navegador conserva apenas arquivos estáticos no cache do aplicativo e um registro local das vendas ainda não confirmadas no IndexedDB. Evite navegação privada e limpeza dos dados do site com vendas pendentes.

Se o navegador detectar que ficou offline durante o atendimento, use Dinheiro, sem descontos nem divisão, por até uma hora desde a última atualização. As unidades são reservadas só neste navegador. Outros caixas podem vender o mesmo item. Não trate a pendência como venda confirmada. O servidor valida operador, loja, turno, preço e estoque ao sincronizar. A data contábil é a da confirmação. Em uma queda sem confirmação, mantenha a janela e os mesmos dados para repetir o envio com a mesma chave.

Ao voltar a conexão, use **Sincronizar vendas** antes do fechamento. Após reiniciar o aplicativo, entre na mesma loja com o mesmo operador e o mesmo perfil do navegador. Se houver conflito, confira os itens e use **Encaminhar ao administrador**. O administrador deve conferir o pagamento, procurar uma venda já registrada, registrar manualmente somente se necessário e informar a solução no painel ou em Caixa. A simples revisão não altera saldo nem estoque. Nunca apague os dados do navegador para limpar a fila.

O administrador pode exigir turnos em Configurações depois que todos fecharem o caixa. Em Financeiro, confira Crédito e Débito com o extrato e informe o líquido e a referência. A taxa é a diferença e afeta o resultado da data de conferência. As devoluções parciais usam o cupom original de pagamento único à vista. O sistema registra a devolução. A loja executa o reembolso no banco ou na maquininha.

No cupom, selecione a largura do papel e configure o mesmo formato no driver. Imprima em escala de 100%, sem cabeçalho nem rodapé do navegador. Valide quantidade, acentos, corte, total, margens e leitura por teclado com Enter no equipamento de cada loja. O cupom não é fiscal.

## Cópias e recuperação

A tarefa Windows **GenioPlay Backup** roda às 10h com o usuário conectado. O agendador tenta compensar um horário perdido. Confira o último resultado no Agendador e as duas linhas OK mais recentes em E:\Backups\GenioPlay\status.log. O script instalado é uma cópia de ops/backup.mjs. Exige Node, Git para Windows, acesso SSH previamente autorizado e espaço livre. Não há descarte automático de cópias externas. Monitore o espaço.

O fluxo pg_dump passa por SSH e é cifrado em AES-256-GCM antes da gravação. O arquivo key.dpapi depende do perfil Windows. Guarde o perfil e a chave. A perda do perfil pode impedir restaurações. Ainda falta uma segunda forma de recuperação independente do computador. As cópias abrangem os dois bancos, não arquivos do servidor, segredos de ambiente ou configuração do Nginx.

Cada execução autentica e descriptografa em memória, restaura em bancos temporários na VPS, conta tabelas e remove os bancos temporários. Para repetir sem sobrescrever produção, na pasta de backup execute:

```powershell
node backup.mjs verify "meucomercio-<data>.enc" "genioplay_portal-<data>.enc"
```

O teste requer memória suficiente para os dumps e espaço na VPS. Em desastre total, primeiro reconstitua PostgreSQL, usuários, permissões e acesso SSH em ambiente limpo. Antes de mudar a aplicação, confira os dados e o isolamento por empresa com os responsáveis. Não restaure com uma função que ignore as políticas de isolamento.

## Operação

O endpoint /api/health confere PostgreSQL e sincronização recente. A rotina ops/health.sh verifica o endpoint e a página de assinaturas. Consulte journalctl -t mc-health e /var/lib/mc-health/last-ok na VPS. O monitor local também para se a VPS inteira cair. Não envia notificações externas.

O Super Admin pode gerar outra senha de loja confirmando o final do documento e registrando o motivo. Aguarde a sincronização e a confirmação no próximo ciclo. As sessões da loja são revogadas na aplicação da nova senha. A senha individual do operador é independente. Uma correção de Pix cria lançamento inverso e preserva a trilha de auditoria.
