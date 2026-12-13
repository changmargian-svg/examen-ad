#!/bin/bash
# ---------------------------------------------------------------------------
# Genera pjsip.conf a partir de la plantilla usando las variables de entorno
# definidas en .env (EXTERNAL_IP, LOCAL_NET, SIP_PASS_1001, SIP_PASS_2001)
# y luego arranca Asterisk con el entrypoint original de la imagen.
# ---------------------------------------------------------------------------
set -e

: "${EXTERNAL_IP:?Debe definir EXTERNAL_IP en el archivo .env}"
: "${LOCAL_NET:=192.168.0.0/24}"
: "${SIP_PASS_1001:?Debe definir SIP_PASS_1001 en el archivo .env}"
: "${SIP_PASS_2001:?Debe definir SIP_PASS_2001 en el archivo .env}"

PLANTILLA=/etc/asterisk/pjsip.conf.template
DESTINO=/etc/asterisk/pjsip.conf

sed \
  -e "s|__EXTERNAL_IP__|${EXTERNAL_IP}|g" \
  -e "s|__LOCAL_NET__|${LOCAL_NET}|g" \
  -e "s|__SIP_PASS_1001__|${SIP_PASS_1001}|g" \
  -e "s|__SIP_PASS_2001__|${SIP_PASS_2001}|g" \
  "$PLANTILLA" > "$DESTINO"

chmod 644 "$DESTINO"

echo "[asterisk] pjsip.conf generado con EXTERNAL_IP=${EXTERNAL_IP} LOCAL_NET=${LOCAL_NET}"

# El entrypoint original ajusta UID/GID y arranca el CMD de la imagen.
exec /usr/local/bin/entrypoint.sh "$@"
