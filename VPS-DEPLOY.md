# Перенос и запуск «DonMatteo Eco System — VPN Blacklist» на вашем VPS в одном Docker Compose (v6.7.43)

Платформа поддерживает **два полноценных режима работы из одного и того же репозитория**:

1. **Текущий режим (GitHub Pages + Actions — 0 ₽):** продолжает работать без каких-либо изменений.
2. **Высоконагруженный режим на вашем VPS (`vps-docker/`):** весь портал, база данных **SQLite WAL**, мгновенные комментарии и пруфы в реальном времени (**Server-Sent Events** < 50 мс для тысяч пользователей), авторизация **GitHub OAuth + Telegram OIDC + Mini App**, судья и Telegram-уведомления работают **в одном Docker Compose** без лимитов GitHub API.

---

## Что происходит при переносе на VPS (0 потерь данных)

При первом запуске контейнер **автоматически мигрирует все ваши данные**:
* Все кейсы (`data/cases/*.json`), их статусы, хронологию, голоса, списки заявителей и Email.
* Все роли и назначения (`data/roles.json`), настройки и внешние базы (`data/config.json`, `feeds/external-sources.json`), привязки GitHub ↔ Telegram (`data/links.json`) и подписки (`data/notifications.json`).
* Все загруженные скриншоты и логи из `evidence/` (копируются в постоянный том `vps-docker/storage/evidence/`).
* Все открытые жалобы, комментарии, реакции и заявки из GitHub Issues (если включено `IMPORT_GITHUB_ISSUES_ON_BOOT=true`).
* **Обратная совместимость для VPN-ботов:** при `SYNC_TO_GITHUB=true` VPS сам зеркалирует обновлённые `blacklist.txt`, `feeds/blacklist-merged.txt`, `feeds/emails-blacklist.txt` и `feeds/blacklist.json` обратно в ваш GitHub-репозиторий (а также раздаёт их напрямую со своего домена `https://blacklist.yourdomain.ru/blacklist.txt`).

---

## Шаг 1. Клонируйте репозиторий на VPS

Подключитесь по SSH к вашему Linux VPS (нужен установленный Docker + Docker Compose v2):

```bash
git clone https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist.git /opt/donmatteo-blacklist
cd /opt/donmatteo-blacklist/vps-docker
cp .env.example .env
nano .env
```

---

## Шаг 2. Заполните `vps-docker/.env`

```env
# Ваш домен (направьте A-запись домена на IP этого VPS)
DOMAIN=blacklist.yourdomain.ru
PUBLIC_BASE_URL=https://blacklist.yourdomain.ru

# Случайный секрет сессий (сгенерируйте командой: openssl rand -hex 32)
JWT_SECRET=<вставьте_случайную_64_символьную_строку>

# 1-клик вход через GitHub OAuth (в GitHub OAuth App добавьте Callback URL:
# https://blacklist.yourdomain.ru/auth/github/callback)
GITHUB_CLIENT_ID=<ваш_GitHub_Client_ID>
GITHUB_CLIENT_SECRET=<ваш_GitHub_Client_Secret>

# Telegram-бот уведомлений и Mini App
TELEGRAM_BOT_TOKEN=<токен_вашего_бота_уведомлений>
ENABLE_BOT_POLLING=false
AUTO_SET_MENU_BUTTON=false

# Опционально: новый Telegram OIDC (из @BotFather -> Bot Settings -> Web Login)
# Allowed Origin: https://blacklist.yourdomain.ru
# Redirect URI:   https://blacklist.yourdomain.ru/auth/telegram/callback
TELEGRAM_OIDC_CLIENT_ID=
TELEGRAM_OIDC_CLIENT_SECRET=

# Импорт из GitHub при старте и зеркалирование списков обратно в GitHub
GITHUB_REPO=DonMatteoVPN/DonMatteo-VPN-Blacklist
GITHUB_REPO_TOKEN=<GitHub_PAT_с_правами_Contents_и_Issues>
IMPORT_GITHUB_ISSUES_ON_BOOT=true
SYNC_TO_GITHUB=true
```

---

## Шаг 3. Запустите всё одной командой

### Вариант А — Автоматический бесплатный HTTPS через встроенный Caddy (если порты 80/443 свободны)

```bash
cd /opt/donmatteo-blacklist/vps-docker
docker compose --profile ssl up -d --build
```

Caddy сам выпустит и будет продлевать SSL-сертификат Let's Encrypt для вашего `DOMAIN`.

### Вариант Б — Через уже установленный на VPS Nginx (если 80/443 заняты другими проектами)

```bash
cd /opt/donmatteo-blacklist/vps-docker
docker compose up -d --build
```

Затем подключите Nginx по готовому шаблону `vps-docker/nginx-example.conf` (в нём уже отключена буферизация для `/api/vps/events`, чтобы комментарии прилетали мгновенно):

```bash
sudo cp /opt/donmatteo-blacklist/vps-docker/nginx-example.conf /etc/nginx/sites-available/donmatteo-blacklist
sudo nano /etc/nginx/sites-available/donmatteo-blacklist   # замените blacklist.yourdomain.ru на ваш домен
sudo ln -s /etc/nginx/sites-available/donmatteo-blacklist /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d blacklist.yourdomain.ru
```

---

## Шаг 4. Проверьте работу

1. Откройте `https://blacklist.yourdomain.ru/api/vps/info` — должен вернуться JSON `"mode": "vps", "realtime": "sse"`.
2. Откройте сам портал `https://blacklist.yourdomain.ru` — в шапке реестра отобразится статус **`Режим VPS Real-Time (SQLite WAL + SSE)`**, все ваши кейсы, роли и пруфы уже на месте.
3. Откройте один и тот же кейс в двух вкладках и напишите комментарий — он появится во второй вкладке **мгновенно (< 50 мс)** без перезагрузки страницы.

---

## Обновление, бэкап и переезд на другой VPS

* **Обновление кода до новой версии из GitHub (данные в `storage/` не трогаются):**
  ```bash
  cd /opt/donmatteo-blacklist && git pull
  cd vps-docker && docker compose up -d --build
  ```
* **Резервная копия базы SQLite + всех пруфов + `.env` в один архив:**
  ```bash
  cd /opt/donmatteo-blacklist/vps-docker
  chmod +x backup.sh restore.sh
  ./backup.sh
  ```
* **Восстановление на новом VPS в 1 команду:**
  ```bash
  ./restore.sh backups/dm-blacklist-backup-YYYYMMDD-HHMMSS.tar.gz
  ```
