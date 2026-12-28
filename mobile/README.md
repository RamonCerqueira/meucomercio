# Meu Comércio para Android

Aplicativo Capacitor com a página de produção e arquivos estáticos incluídos no APK. O WebView usa o domínio da loja para que a sessão HTTPS permaneça no mesmo endereço. O cliente nativo deixa o Android enviar as rotas /api/ diretamente ao servidor. O aplicativo não contém senha, token de loja nem banco de dados.

## Publicação automática no Windows

O Agendador de Tarefas executa **Meu Comercio - Publicar Android** no login e a cada cinco minutos. O computador precisa estar ligado, com o usuário da assinatura conectado e com internet. Se ficar desligado, a próxima execução publicará a versão mais recente. Não há execução de Gradle nem armazenamento de chave de assinatura na VPS.

O publicador usa o identificador da compilação Next.js implantada em /var/www/meucomercio/.next/BUILD_ID. Alterações locais, commits sem implantação e reinícios da API não geram APK. Cada compilação web publicada com identificador novo dispara uma geração usando a página HTML e os recursos estáticos dessa versão via SSH. O projeto nativo é o desta máquina. Mantenha-o atualizado ao modificar plugins, ícones ou o código Java.

Use Node 22, Git para Windows, JDK 21, Android SDK 36 e Build Tools 35.0.0. Se necessário configure MC_JAVA_HOME e ANDROID_HOME. Para reinstalar o agendamento na máquina com a chave original, na raiz do projeto execute no PowerShell

```powershell
npm ci --prefix mobile
.\mobile\schedule.ps1
```

Para conferir se há compilação pendente, use `node mobile/publish.mjs --check`. Para executar imediatamente, sem outra publicação em andamento, use `node mobile/publish.mjs`. O registro de publicações e erros fica em releases/android.log. Se uma compilação falhar, a tarefa tentará novamente no próximo ciclo.

O código da versão aumenta a partir do último publicado. O script rejeita uma assinatura diferente da versão 1.0, valida o nome do pacote e confere o SHA-256 na VPS. A versão ativa é selecionada por uma troca atômica do link releases/current para o diretório numerado, com bloqueio contra atualizações concorrentes. O link e o QR usam /android/MeuComercio.apk. O Nginx atende também o endereço antigo /android/MeuComercio-1.0.apk com o binário atual. A versão e o tamanho vêm de /android/version.json. Os arquivos locais ficam em releases/MeuComercio-<versão>.apk.

Preserve %LOCALAPPDATA%\GenioPlay\MeuComercio\signing e o acesso ao perfil Windows que protege android.dpapi. Não publique essa pasta. Sem a chave original não é possível atualizar o app já instalado mantendo a mesma identidade.

## Validação no aparelho

Instale o APK assinado. Entre no endereço da loja usando CPF ou CNPJ e selecione o operador. Confirme a busca, venda, fechamento e impressão pelo serviço do Android. O APK tem sua própria fila local, separada da fila do navegador. Sincronize as vendas antes de limpar os dados ou desinstalar. O login e o carregamento inicial exigem internet. A impressão depende de um serviço de impressão compatível com o equipamento. Não há integração direta ESC/POS ou Bluetooth.

Desde a versão 1.1, o login no app anuncia uma atualização quando a versão publicada é superior à instalada. O botão abre o download no navegador. A instalação exige confirmação no Android. A versão 1.0 não possui esse aviso. Atualize-a pelo link web.
