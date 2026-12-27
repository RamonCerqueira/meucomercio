# Meu Comércio para Android

Aplicativo Capacitor com a página de produção e arquivos estáticos incluídos no APK. O WebView usa o domínio da loja para que a sessão HTTPS permaneça no mesmo endereço. O cliente nativo deixa o Android enviar as rotas /api/ diretamente ao servidor. O aplicativo não contém senha, token de loja nem banco de dados.

## Compilar no Windows

Use Node 22, JDK 21, Android SDK 36 e Build Tools 35.0.0. Configure JAVA_HOME e ANDROID_HOME. Na raiz do projeto, com as dependências do projeto instaladas, execute no PowerShell

```powershell
npm ci --prefix mobile
node node_modules/next/dist/bin/next build --webpack
.\mobile\release.ps1
```

O script copia a página pré-renderizada e os recursos públicos da compilação, sincroniza o Capacitor e gera dist/MeuComercio.apk. A primeira assinatura cria uma chave local em %LOCALAPPDATA%\GenioPlay\MeuComercio\signing. O arquivo android.dpapi depende do perfil Windows usado na criação. Preserve a chave de assinatura e o acesso ao perfil para futuras atualizações. Não envie a chave ao Git. Incremente versionCode e versionName em android/app/build.gradle em cada nova versão.

## Validação no aparelho

Instale o APK assinado. Entre no endereço da loja usando CPF ou CNPJ e selecione o operador. Confirme a busca, venda, fechamento e impressão pelo serviço do Android. O APK tem sua própria fila local, separada da fila do navegador. Sincronize as vendas antes de limpar os dados ou desinstalar. O login e o carregamento inicial exigem internet. A impressão depende de um serviço de impressão compatível com o equipamento. Não há integração direta ESC/POS ou Bluetooth.

A interface é empacotada. Para entregar mudanças visuais no Android, distribua uma nova versão assinada. O servidor permanece centralizado e atende o aplicativo e o navegador.
