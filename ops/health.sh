#!/bin/sh
set -eu
state=/var/lib/mc-health
install -d -m 700 "$state"
check(){
 curl --fail --silent --max-time 12 https://meucomercio.genioplay.com.br/api/health | grep -Fq '"database":true,"licenses":true' &&
 curl --fail --silent --max-time 12 https://portal.genioplay.com.br/admin/subscriptions >/dev/null
}
if check; then
 if test -e "$state/incident"; then
  logger -t mc-health 'Serviços restabelecidos'
  mv "$state/incident" "$state/last-incident"
 fi
 date -Is > "$state/last-ok"
else
 if ! test -e "$state/incident"; then
  date -Is > "$state/incident"
  logger -p user.err -t mc-health 'Falha de disponibilidade ou sincronização'
 fi
 exit 1
fi
