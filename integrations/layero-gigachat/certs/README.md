# CA НУЦ Минцифры

`russiantrustedca.pem` — сертификат цепочки Russian Trusted (НУЦ Минцифры),
которым подписаны `ngw.devices.sberbank.ru` и `gigachat.devices.sberbank.ru`.
Без него Node отвечает `SELF_SIGNED_CERT_IN_CHAIN` / `UNABLE_TO_VERIFY_LEAF_SIGNATURE`.

- subject: `CN=Russian Trusted Sub CA`, O=`The Ministry of Digital Development and Communications`, C=RU
- issuer: `CN=Russian Trusted Root CA`
- срок действия: до 2027-03-06
- SHA-256 файла: `6d1b66e7c1aa2512ad3abb50d6a6f144c9ee9d80fd7fbe1c9255a39f8e790944`

## Как обновить

1. Скачать актуальный файл с сайта НУЦ: <https://gu-st.ru/content/lending/russiantrustedca.pem>
2. Сверить, что это тот же сертификат:

   ```bash
   openssl x509 -in russiantrustedca.pem -noout -subject -issuer -dates
   openssl x509 -in russiantrustedca.pem -noout -fingerprint -sha256
   ```

3. Заменить файл, закоммитить и пере-деплоить приложение на Layero.
4. Проверить: `curl -sS https://<app>.layero.app/health`, затем OAuth-запрос —
   ошибка `GIGACHAT_TLS` должна исчезнуть.

Путь в env Layero: `NODE_EXTRA_CA_CERTS=/app/certs/russiantrustedca.pem`.
Файл читается один раз при старте процесса — после замены нужен рестарт
(пере-деплой или перезапуск приложения).
