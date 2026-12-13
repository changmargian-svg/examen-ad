FROM andrius/asterisk:latest

# Configuración propia de la práctica
COPY conf/pjsip.conf.template /etc/asterisk/pjsip.conf.template
COPY conf/extensions.conf      /etc/asterisk/extensions.conf
COPY conf/rtp.conf             /etc/asterisk/rtp.conf

# Genera pjsip.conf con la IP/puertos del .env y arranca Asterisk
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

ENTRYPOINT ["/entrypoint.sh"]

# Al definir ENTRYPOINT, Docker borra el CMD heredado: lo declaramos de nuevo.
CMD ["/usr/sbin/asterisk", "-vvvdddf", "-T", "-W", "-U", "asterisk", "-p"]
