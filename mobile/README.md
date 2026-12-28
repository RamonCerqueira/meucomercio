# Meu Comércio para Android

Aplicativo Capacitor com a página de produção e arquivos estáticos incluídos no APK. O WebView usa o domínio da loja para que a sessão HTTPS permaneça no mesmo endereço. O cliente nativo deixa o Android enviar as rotas /api/ diretamente ao servidor. O aplicativo não contém senha, token de loja nem banco de dados.

## Publicação automática na VPS

O timer mc-android.timer verifica a versão web a cada cinco minutos. O serviço mc-android.service gera o próximo APK quando o BUILD_ID da página em produção muda. Alterações locais, commits sem implantação e reinícios da API não geram APK. O agendamento anterior do Windows foi desativado.

O serviço lê a página e os arquivos estáticos da pasta .next ativa e extrai mobile e public do commit implantado. Node 22, JDK 21 em /opt/mc-jdk21 e Android SDK 36 em /var/lib/mcandroid/sdk permitem compilar com um único worker e prioridade reduzida. O usuário mcandroid compila sem acesso à chave. O serviço usa Build Tools 35 em /opt/mc-sign-tools e recebe a chave e a senha mediante LoadCredentialEncrypted. Os arquivos protegidos em /etc/mc-sign dependem do segredo do host. Um administrador root da VPS tem acesso à assinatura. Não inclua esses arquivos em commits.

Para acompanhar a tarefa, execute na VPS

```sh
systemctl list-timers mc-android.timer
journalctl -u mc-android.service -n 40 --no-pager
curl -fsS https://meucomercio.genioplay.com.br/android/version.json
```

Para antecipar a verificação use `systemctl start --no-block mc-android.service`. Em caso de falha, o APK anterior permanece ativo e o timer tenta novamente. Os arquivos de operação estão em ops/mc-android, ops/mc-android.service e ops/mc-android.timer. Ao alterá-los, atualize também /usr/local/sbin/mc-android e /etc/systemd/system e recarregue o systemd. O script Windows fica reservado para contingência com o timer parado.

O código da versão aumenta a partir do último publicado. O script valida a assinatura original, pacote, código e identificador web e calcula o SHA-256. A versão ativa muda por troca atômica de releases/current na VPS, com bloqueio contra publicações concorrentes. O botão e o QR usam /android/MeuComercio.apk. O Nginx atende também o endereço antigo /android/MeuComercio-1.0.apk com a versão atual. Os metadados vêm de /android/version.json.

Preserve %LOCALAPPDATA%\GenioPlay\MeuComercio\signing e o acesso ao perfil Windows que protege android.dpapi. Não publique essa pasta. Sem a chave original não é possível atualizar o app já instalado mantendo a mesma identidade.

## Validação no aparelho

Instale o APK assinado. Entre no endereço da loja usando CPF ou CNPJ e selecione o operador. Confirme a busca, venda, fechamento e impressão pelo serviço do Android. O APK tem sua própria fila local, separada da fila do navegador. Sincronize as vendas antes de limpar os dados ou desinstalar. O login e o carregamento inicial exigem internet. A impressão depende de um serviço de impressão compatível com o equipamento. Não há integração direta ESC/POS ou Bluetooth.

Desde a versão 1.1, o login no app anuncia uma atualização quando a versão publicada é superior à instalada. O botão abre o download no navegador. A instalação exige confirmação no Android. A versão 1.0 não possui esse aviso. Atualize-a pelo link web.
