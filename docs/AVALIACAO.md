# Meu Comércio • Avaliação de prontidão

**98 de 100 para o escopo de uma loja de bairro, com conexão para login e sincronização.** Estimativa funcional de 27/12/2026, pelos pesos anteriores. Não mede disponibilidade nem certificação fiscal. A base anterior era 74. Os 24 pontos adicionais correspondem às entregas abaixo.

| Área | Antes | Agora | Evidência e limite |
|---|---:|---:|---|
| Venda e estoque | 17 | 20/20 | Compra com vários produtos, desconto por item e devolução proporcional de pagamento único à vista. Fiado e pagamentos divididos não têm devolução parcial. |
| Empresas e assinaturas | 16 | 20/20 | Recuperação com confirmação de sincronização, aviso de vencimento no painel e estorno auditado de Pix. Sem disparo de mensagens. |
| Caixa e financeiro | 11 | 15/15 | Turnos opcionais por operador e conciliação manual com taxa real por cartão. |
| Uso no balcão | 13 | 13/15 | Simulação pelo navegador. Faltam impressora e leitor físicos e teste assistivo com leitor de tela. |
| Continuidade | 10 | 15/15 | Cópias externas restauradas, verificação de saúde com incidentes e fila de vendas em dinheiro com revisão. Requer sessão aberta. Monitor local à VPS, chave ligada ao perfil Windows. |
| Gestão e escala | 7 | 15/15 | Paginação, atualização incremental, fechamento e indicadores no PostgreSQL, teste de volume, curva ABC, margem por categoria e giro pelo estoque médio diário. A primeira carga ainda percorre o histórico para as listagens e gráficos locais. |

O giro usa as unidades vendidas líquidas e a média aritmética dos saldos de fechamento no período, incluindo hoje até a consulta, no fuso de São Paulo. Antes do cadastro o saldo é zero. Nos inventários novos fica registrada a diferença contada. Se faltar essa diferença em um inventário antigo que afete a média, a interface mostra histórico insuficiente. O teste isolado verifica fechamentos de 10 e 8 unidades, média 9 e lucro de 2 centavos.

O [aplicativo Android](../mobile/README.md) foi compilado e assinado. A verificação do pacote não substitui o teste em aparelho, impressora ou leitor físico.

## Desempenho

Em schema descartável na VPS com 10.000 produtos e 100.000 lançamentos sintéticos, 100 operações sequenciais por cenário, o percentil 95 foi de 4,41 ms por busca exata de SKU, 70,14 ms por venda de um item e 110,54 ms por consulta dos 100 movimentos. Nenhuma operação falhou. O maior RSS do processo de teste nas três amostras foi 116 MiB. O ensaio mede banco e código de servidor, sem transmissão ao navegador, renderização, filas de múltiplos caixas ou saturação do servidor. Para repetir após compilar a API, use `node --env-file=.env tests/volume.mjs`.

## Próximas validações

1. Homologar impressão, leitor, teclado e leitor de tela em balcão real.
2. Validar a instalação no Android e o fluxo de impressão com o serviço do fabricante.
3. Simular perda da VPS e do perfil Windows, definir recuperação independente da chave e implantar monitoramento externo. Consulte [a rotina de continuidade](CONTINUIDADE.md).

## Como verificar

- API da loja: `node --import tsx --test api/store.test.ts`. Usa schema temporário e exige permissão de criação. Verifica também a virada da tolerância e o bloqueio manual.
- Interface: com a API compilada e Next.js em 127.0.0.1:4311, `node --env-file=.env tests/isolated.mjs`. A API de teste roda na porta 14312. A venda simulada perde a primeira resposta. O reenvio deve gerar o mesmo cupom e deixar uma unidade no estoque. O teste substitui o diálogo de impressão e não imprime em papel.
- Portal: na raiz do GenioPlayPortal, com a API compilada, `node --env-file=.env apps/api/test/billing.cjs`. Usa schema temporário para testar Pix concorrente, mês curto, documento, licença e lançamento.
- Recuperação: foram restauradas cópias novas dos dois bancos em bases descartáveis na VPS e conferidas as tabelas. Ainda é necessária uma simulação com dados representativos em outro servidor.
