# Meu Comércio • Avaliação de prontidão

**74 de 100 para uma loja de bairro operando online.** Avaliação técnica de 27/12/2026. A nota usa pesos de produto e considera a proposta inicial e as mudanças posteriores. Não representa percentual de código pronto, disponibilidade medida ou auditoria de conformidade.

Os pontos abaixo são por capacidade. Para revisar a nota, repita os testes, colete evidência de uso onde indicada e só então some os pontos pendentes. O Pix manual atende à escolha atual.

| Área | Obtidos | Critério atendido | Para alcançar o máximo |
|---|---:|---|---|
| Venda e estoque | 17/20 | Venda com baixa transacional e proteção a reenvio (6), preço e custo histórico (3), carrinho, pagamentos e comprovante (4), entrada, inventário e alertas (4) | Devolução parcial (1), desconto por item (1), compra com vários produtos (1) |
| Empresas e assinaturas | 16/20 | Isolamento de lojas (5), cadastro por documento e equipe (4), cobrança Pix com lançamento financeiro (4), vencimento e restrições (3) | Recuperação da senha da loja (2), lembretes e correção auditada de mensalidades (2) |
| Caixa e financeiro | 11/15 | Movimentações e conferência (4), fiado, limite e baixas parciais (4), resultado gerencial (3) | Turnos obrigatórios e conferência por operador configuráveis (2), conciliação e taxas reais (2) |
| Uso no balcão | 13/15 | Navegação nas doze áreas em duas larguras (5), atalhos, busca e alertas (4), tema, preço sugerido e impressão pelo navegador (4) | Homologação da impressora e leitor reais (1), acessibilidade com teclado e leitor de tela (1) |
| Continuidade e controle de acesso | 10/15 | Perfis validados na API (3), sessões e separação entre lojas (2), backup local e restauração isolada (3), HTTPS e processos gerenciados (2) | Backup externo com restauração (2), monitoramento da licença e incidentes (1), venda offline com reconciliação de conflitos (2) |
| Gestão e escala | 7/15 | Indicadores e ranking (3), relatórios por período (2), consultor baseado em regras e reposição (2) | Paginação e agregações no banco (3), testes de carga (2), curva ABC, giro e lucro por categoria (3) |

## Ordem sugerida

1. **Continuidade da loja.** Recuperar senha pelo Super Admin com confirmação, registro do responsável e encerramento de sessões. Mostrar quando a última sincronização falhou. Restaurar backup externo em ambiente isolado. Prever a perda de acesso à VPS inteira.
2. **Operação diária.** Testar impressora, papel e leitor usados na loja. Permitir turno obrigatório como opção. Bloquear movimentos após o fechamento e registrar reabertura autorizada. Incluir devolução parcial com vínculo ao item e impacto financeiro.
3. **Desempenho.** Trocar consultas completas por páginas e totais do período no servidor. Testar com 10 mil produtos e 100 mil movimentos em base isolada. Registrar latência de busca e venda no percentil 95, além de erros e memória.
4. **Queda de internet.** Antes de liberar venda offline, testar duplicidade, conflito de estoque entre terminais, data do movimento, recuperação do navegador e vencimento da licença. A proteção ao reenvio atual vale para a mesma operação na janela aberta.
5. **Gestão.** Entregar curva ABC, dinheiro parado, lucro por categoria e conciliação por forma de pagamento. Definir quais integrações fiscais e de impressão fazem sentido para a loja. O comprovante atual é não fiscal.

## Como verificar

- API da loja: `node --import tsx --test api/store.test.ts`. Usa schema temporário e exige permissão de criação. Verifica também a virada da tolerância e o bloqueio manual.
- Interface: com a API compilada e Next.js em 127.0.0.1:4311, `node --env-file=.env tests/isolated.mjs`. A API de teste roda na porta 14312. A venda simulada perde a primeira resposta. O reenvio deve gerar o mesmo cupom e deixar uma unidade no estoque. O teste substitui o diálogo de impressão e não imprime em papel.
- Portal: na raiz do GenioPlayPortal, com a API compilada, `node --env-file=.env apps/api/test/billing.cjs`. Usa schema temporário para testar Pix concorrente, mês curto, documento, licença e lançamento.
- Recuperação: foram restauradas cópias novas dos dois bancos em bases descartáveis na VPS e conferidas as tabelas. A loja estava vazia. Ainda é necessária uma simulação com dados representativos em outro servidor.
