# Auditoria da interface web • 28/12/2026

## Login em produção

O Chrome verificou larguras de 320, 390, 768, 1024 e 1366 px. Em todas elas, o início do texto dos dois campos coincidiu e a página coube na largura da janela. A tela de entrada passou na verificação automatizada com axe-core.

| Achado | Alteração |
| --- | --- |
| Documento sem margem interna | Ícone de identificação, mesma altura e recuo da senha. Campos simples do administrador preservam o espaçamento. |
| Senha revelada ao voltar ou confirmação desatualizada | A volta oculta a senha e a confirmação é revalidada ao editar a primeira senha. |
| Contraste do foco, menu ativo, atalhos, mensagens e avisos | Contorno de foco e cores de texto e fundo ajustados. |
| Controles sem indicação de estado | A navegação informa a página atual, a abertura do menu e a ação de mostrar ou ocultar a senha. O fechamento do contato tem nome acessível. |
| Sem acesso à instalação | Link direto no login da loja e QR Code acima de 960 px. O segundo passo de seleção de usuário não exibe a instalação. |

## Download Android

O QR foi lido a partir da captura de tela do navegador. O endereço decodificado corresponde ao [APK 1.0](https://meucomercio.genioplay.com.br/android/MeuComercio-1.0.apk). O arquivo baixado pelo link tem 3.554.029 bytes e SHA-256 igual ao original assinado.

`f8f7625c9fb8d04c3d2ecdf137814cad19c2b13610c1528e954edfaa62f0c8a5`

O Nginx entrega o APK diretamente da pasta releases da loja na VPS. Para futuras versões, manter o endereço antigo, publicar o novo arquivo, atualizar a rota, o link, o tamanho e o QR Code em conjunto e repetir a comparação. A versão nativa já distribuída incorpora a interface da compilação original.

## Área autenticada

O ensaio de layout com dados simulados percorreu Visão geral, Frente de caixa, Produtos, Estoque, Compras, Caixa, Financeiro, Clientes, Fornecedores, Relatórios, Meu Consultor e Configurações. Não houve excesso de largura da página em 320, 390 ou 1440 px. A verificação automatizada de regras WCAG 2.0 e 2.1 A e AA em 1440 px detectou falhas de contraste antes dos ajustes e nenhuma violação nas mesmas telas após a correção.

O ensaio cobre os estados iniciais desses módulos. Não certifica todos os diálogos, temas, combinações de dados ou tecnologias assistivas. A câmera física e a instalação em telefone não participaram da verificação.
