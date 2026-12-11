# Интеграция Telegram Mini App и авторизации через Telegram в вашего бота уведомлений (v5.5.3)

Вы можете открыть портал **DonMatteo Eco System — VPN Blacklist** прямо внутри вашего Telegram-бота уведомлений как нативный **Telegram Mini App** и включить **вход через Telegram** (как внутри Mini App без единого клика, так и в обычном браузере через Telegram Login Widget).

Интеграция состоит из **двух уровней** — можно подключить только Уровень 1 (0 ₽, без сервера, за 1 минуту) или оба уровня сразу (полноценный вход через Telegram с подачей жалоб без аккаунта GitHub).

---

## Уровень 1 — Запуск портала как Mini App в боте уведомлений (БЕЗ сервера, за 1 минуту)

Работает прямо сейчас на чистом GitHub Pages без VPS:

1. Откройте **`@BotFather`** в Telegram и отправьте команду `/mybots`.
2. Выберите **вашего бота уведомлений** (того самого, токен которого добавлен в `TELEGRAM_BOT_TOKEN`).
3. Перейдите в **Bot Settings → Menu Button → Configure menu button**:
   * **URL:** `https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist`
   * **Text (название кнопки):** `🛡️ Blacklist` (или `Открыть ЧС`)
4. *(По желанию, для прямой короткой ссылки `t.me/ВашБот/app`)*: в `@BotFather` отправьте `/newapp`, выберите вашего бота, укажите название `VPN Blacklist`, загрузите иконку `assets/dm-blacklist-512.png`, вставьте **Web App URL:** `https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist` и короткое имя `app`.
5. На портале откройте **👑 Управление → ⚙️ Настройки и уведомления** и убедитесь, что стоит галочка **☑ Открывать кейсы из уведомлений прямо в Telegram Mini App** (`telegramMiniAppEnabled: true` — включена по умолчанию).

**Что сразу заработает на Уровне 1:**
* В вашем боте появится синяя кнопка **`🛡️ Blacklist`**, открывающая портал прямо внутри Telegram в тёмной теме.
* Все новые уведомления в личке с ботом будут приходить с кнопкой **`📱 Открыть в Mini App`** — нажатие откроет конкретную жалобу или кейс прямо внутри Telegram.
* В окне колокольчика **`🔔`** ваш Telegram Chat ID будет подставляться автоматически.

---

## Уровень 2 — Полная авторизация через Telegram (без аккаунта GitHub)

Чтобы пользователи могли **входить через Telegram** (автоматически в Mini App и через виджет в браузере), подавать жалобы, загружать пруфы, комментировать и сохранять уведомления **вообще без аккаунта GitHub**, разверните готовую заготовку из папки `telegram-miniapp-server/` на вашем VPS.

> Сервер написан на чистом Node.js 24 **без сторонних npm-зависимостей** (образ ~45 МБ), криптографически проверяет подпись `HMAC-SHA256` от Telegram (`WebAppData` и Login Widget) и проксирует записи в репозиторий через ваш серверный `GITHUB_REPO_TOKEN`.

### Шаг 1. Подготовьте домен и GitHub Token

1. Создайте поддомен для бэкенда авторизации, например `bl-auth.yourdomain.ru`, и направьте A-запись на IP вашего VPS.
2. В **`@BotFather`** привяжите домен для Telegram Login Widget (чтобы вход через Telegram работал и в обычном браузере):
   * Отправьте `/setdomain` → выберите вашего бота → отправьте `donmatteovpn.github.io` *(именно домен портала, где показывается виджет)*.
3. Создайте GitHub Personal Access Token (`https://github.com/settings/tokens/new`):
   * Права: `repo` (или Fine-grained token для `DonMatteoVPN/DonMatteo-VPN-Blacklist` с правами **Contents: Read & Write** и **Issues: Read & Write**).

### Шаг 2. Запустите `telegram-miniapp-server` в Docker на VPS

Скопируйте папку `telegram-miniapp-server/` на ваш сервер (например, в `/opt/donmatteo-tg-auth`) и выполните:

```bash
cd /opt/donmatteo-tg-auth
cp .env.example .env
nano .env
```

Заполните `.env`:

```env
PORT=3080
TELEGRAM_BOT_TOKEN=<токен_вашего_бота_уведомлений_из_BotFather>
GITHUB_REPO_TOKEN=<ваш_GitHub_PAT_с_правами_Contents_и_Issues>
GITHUB_REPO=DonMatteoVPN/DonMatteo-VPN-Blacklist
PORTAL_URL=https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist
JWT_SECRET=<сгенерируйте командой: openssl rand -hex 32>
SESSION_TTL_HOURS=168

# Поставьте true, если бот НЕ запущен в другом скрипте с getUpdates!
# Если этим же токеном уже управляет другой бот, поставьте false.
ENABLE_BOT_POLLING=true
AUTO_SET_MENU_BUTTON=true
```

Запустите контейнер:

```bash
docker compose up -d --build
curl http://127.0.0.1:3080/health
```

*Проверка:* `curl` вернёт `{"ok":true,"service":"DonMatteo VPN Blacklist Telegram Mini App Auth","version":"5.5.0",...}`.

### Шаг 3. Настройте HTTPS (Nginx + Certbot)

Telegram требует строгий **HTTPS** для запросов из Mini App. Скопируйте конфиг из `telegram-miniapp-server/nginx-example.conf` в `/etc/nginx/sites-available/bl-auth`, замените `bl-auth.yourdomain.ru` на ваш домен и выпустите сертификат:

```bash
sudo ln -s /etc/nginx/sites-available/bl-auth /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d bl-auth.yourdomain.ru
```

*Проверка:* откройте в браузере `https://bl-auth.yourdomain.ru/health` — должен открыться JSON `{"ok":true,...}` по HTTPS без ошибок сертификата.

### Шаг 4. Включите Telegram-авторизацию на портале

1. Откройте портал под аккаунтом администратора → **👑 Управление → ⚙️ Настройки и уведомления**:
   * **Telegram Auth / Mini App Backend URL:** `https://bl-auth.yourdomain.ru`
   * **Username Telegram-бота (без @):** например, `DonMatteoBlacklistBot`
   * **Открывать кейсы из уведомлений прямо в Telegram Mini App:** `☑`
2. Нажмите **«Сохранить настройки»**.

### Шаг 5. Выдача ролей пользователям, вошедшим через Telegram

Пользователи Telegram имеют идентификатор формата **`tg:<telegram_id>`** (например, `tg:123456789`). Вы можете выдавать им роли (`moderator`, `trusted` и др.) прямо в `data/roles.json` в блоке `"assignments"`:

```json
"assignments": {
  "DonMatteoVPN": "admin",
  "tg:123456789": "moderator"
}
```

### Проверка работы

1. Откройте вашего бота в Telegram и отправьте `/start` → бот покажет ваш Chat ID и кнопку **`📱 Открыть VPN Blacklist (Mini App)`**.
2. Нажмите на кнопку → портал откроется внутри Telegram, автоматически проверит криптографическую подпись `initData` и авторизует вас как **`✈️ Ваше Имя`**.
3. Откройте портал в обычном браузере (вкладка Инкогнито) → в окне входа появится кнопка **Telegram Login Widget** для входа с любого ПК или телефона без GitHub.
