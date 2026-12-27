# Meu Comércio • Conferência da proposta

Referência [Sistema para loja de variedades](chatgpt-conversation://6b3129ee-95a0-83e8-a740-30129881bbb3), quatro respostas completas. As três referências visuais chegaram como pesquisas de imagens, sem anexos. O painel prioriza os quatro indicadores e a venda rápida. O PDV mantém o carrinho ao trocar de módulo. No celular o menu lateral abre sob demanda. A identidade usa Plus Jakarta Sans, branco e verde-esmeralda. Os números da proposta eram ilustrativos.

## O que verificar na loja

| Área | Fluxo disponível | Pendente na proposta |
|---|---|---|
| Visão geral | Filtrar vendas e margem, consultar caixa, custo do estoque, tendência semanal e alertas | Atualização em tempo real |
| Frente de caixa | Escanear, favoritar no cadastro, mudar quantidade, descontar no total, dividir em duas formas, calcular troco, fiar, imprimir pelo navegador e estornar venda inteira sem baixas | Desconto por item, devolução parcial, impressora térmica dedicada, WhatsApp, emissão fiscal |
| Produtos | Preencher código interno e de barras, categoria, unidade, fornecedor, localização e validade. Simular margem e taxas | Múltiplos códigos por produto, gestão de categorias |
| Estoque | Registrar perda, contagem física, entrada e saída por venda. Conferir custo médio e histórico | Importação XML e análise de baixo giro |
| Compras | Registrar entrada por produto e fornecedor. Conferir valor pago e custo médio | Pedido com vários itens e parcelamento vinculado |
| Caixa | Fundo, suprimento, sangria, contagem e diferença | Sessão obrigatória por operador e bloqueio com caixa fechado |
| Financeiro | Registrar despesa ou conta a pagar, conta a receber e baixas parciais. Conferir resultado estimado | DRE completa, taxas reais de cartão, conciliação, recorrência e separação bancária |
| Clientes | Cadastrar limite, vender fiado, acompanhar dívida, vencimento e pagamentos | Edição de cliente, lembretes e comprovante de baixa |
| Fornecedores | Cadastrar contato, associar compras e ver histórico | Atualizar cadastro, consultar obrigações vinculadas |
| Relatórios | Filtrar datas, imprimir resumo, consultar ticket, ranking por quantidade e meios de pagamento | Curva ABC, lucro por categoria, comparação mensal e horários de pico |
| Meu Consultor | Ver lucro bruto do mês, movimento semanal e sugestão de compra baseada no estoque mínimo | Previsão por velocidade de venda, itens parados, ponto de equilíbrio e perguntas livres |
| Configurações | Tema, nome da loja, equipe com cinco vagas, administrador, operador completo e perfil somente PDV | Permissões granulares e auditoria completa |

## Limites antes da operação comercial

- Cada loja tem código, senha e usuários próprios. Os dados operacionais usam políticas por loja e cada novo lançamento registra o operador. Ainda não há agrupamento de filiais por empresa.
- O PDV depende da conexão. Para operar offline, persistir o catálogo e a fila local, usar identificador único por venda e testar reconexão, reenvio e conflito de estoque antes de confirmar sincronização.
- As formas de pagamento são registros manuais. Receber Pix ou cartão exige confirmação externa. O comprovante não tem valor fiscal.
- A caixa física considera os lançamentos em dinheiro desde o fechamento anterior. O resultado estimado considera vendas menos custo, despesas e baixas a pagar. Não lance a mesma despesa duas vezes.
- O banco está na VPS. Web e API usam 4311 e 4312 no ambiente atual. O sistema está publicado com Nginx, HTTPS, Git e PM2 sem Docker. O plano e o vencimento vêm do Super Admin. Consulte a [avaliação técnica](AVALIACAO.md).
- Aplicativo instalável, catálogo público e automação comercial em SaaS continuam no roteiro. Planos e preços citados na conversa eram hipóteses.
