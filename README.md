<div align="center">

<img src="assets/dm-blacklist-512.png" alt="DonMatteo Eco System — VPN Blacklist" width="144" />

# DonMatteo Eco System — VPN Blacklist

**Открытая платформа сообщества для ведения общих чёрных списков VPN (Telegram ID, `@username` и Email) — 100% на GitHub без сервера и без Cloudflare.**

<br />

### 🌐 Открыть веб-портал и реестр:
## 👉 [**donmatteovpn.github.io/DonMatteo-VPN-Blacklist ↗**](https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist)

[![Открыть портал](https://img.shields.io/badge/ОТКРЫТЬ_ПОРТАЛ-DonMatteo_VPN_Blacklist-ff7a18?style=for-the-badge&logo=githubpages&logoColor=white)](https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist)
[![Версия](https://img.shields.io/badge/Версия-v6.7.26_Zero--Server-a855f7?style=for-the-badge&logo=githubactions&logoColor=white)](SETUP.md)
[![Расширение Chrome](https://img.shields.io/badge/Расширение_Chrome-v6.7.26-10b981?style=for-the-badge&logo=googlechrome&logoColor=white)](https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip)
[![Релизы](https://img.shields.io/badge/GitHub-Releases-38bdf8?style=for-the-badge&logo=github&logoColor=white)](https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases)

</div>

---

## Подключение к VPN-боту, веб-кабинету или CRM

Текстовые списки формируются в стандартном формате `<telegram_id> # <причина бана>` (и `<email> # ID <telegram_id> — <причина>`), совместимом с популярными VPN-ботами и панелями:

| Фид | Что внутри | Ссылка |
| --- | --- | --- |
| **Проверенный ЧС (Telegram ID)** | Только подтверждённые кейсы сообщества с доказательствами (разбаненные удаляются автоматически) | `https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/refs/heads/main/blacklist.txt` |
| **Объединённый ЧС (макс. охват)** | Проверенная база DonMatteo + **все подключённые внешние списки** из админ-панели (минус разбаненные) | `https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/refs/heads/main/feeds/blacklist-merged.txt` |
| **Заблокированные Email** | Все Email-адреса подтверждённых нарушителей с привязкой к Telegram ID | `https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/refs/heads/main/feeds/emails-blacklist.txt` |
| **JSON API (для панелей и CRM)** | Полная структура со статистикой, источниками, числом заявителей, Email и ссылками на досье | `https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/refs/heads/main/feeds/blacklist.json` |

<details>
<summary>Пример конфигурации <code>.env</code> для VPN-бота</summary>

```env
# Вариант 1 — только проверенные баны с доказательствами
BLACKLIST_CHECK_ENABLED=true
BLACKLIST_GITHUB_URL=https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/refs/heads/main/blacklist.txt

# Вариант 2 — максимальный охват (DonMatteo + все подключённые внешние базы)
BLACKLIST_CHECK_ENABLED=true
BLACKLIST_GITHUB_URL=https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/refs/heads/main/feeds/blacklist-merged.txt
```

</details>

---

## Ключевые возможности v6.7.26

* **Два режима работы на выбор — GitHub Pages (0 ₽) или All-in-One VPS Docker Compose (`vps-docker/`):** можно начать полностью бесплатно на GitHub Pages и в любой момент одной командой перенести весь форум со всеми кейсами и пруфами на свой VPS (SQLite WAL + Real-Time SSE < 50 мс + встроенные GitHub OAuth и Telegram OIDC + автозеркалирование списков обратно в GitHub).
* **100% без сервера и без Cloudflare:** портал работает на GitHub Pages, логика вердиктов, синхронизации внешних баз и Telegram-уведомлений — на GitHub Actions (Node.js 24), а подтверждённая авторизация в расширении Chrome — через официальный **GitHub OAuth Device Flow**.
* **Единая ветка, единая папка пруфов и учёт всех пожаловавшихся (`reporters[]`):** повторные жалобы и новые доказательства на одного и того же нарушителя не создают дубли — они объединяются в существующую папку `evidence/<категория>/<ID>_<user>/` и ветку, а на карточке виден стек аватаров и счётчик всех заявителей (`👥 Жалоб: N`).
* **Поддержка Email-адресов нарушителей:** Email указываются при подаче жалобы или добавлении пруфов, ищутся через единый поиск, попадают в `feeds/emails-blacklist.txt`, Telegram-уведомления и браузерный радар.
* **Полный цикл банов и разбанов с вечной историей:** у админов и модераторов доступны кнопки **Выдать бан / Снять бан**. При разбане ID сразу пропадает из активных списков ботов, но карточка и вся хронология остаются в поиске и архиве с бейджем `📜 Ранее был в ЧС`.
* **Персональные и обязательные уведомления (Telegram + Push в браузере):**
  * Каждый пользователь через колокольчик `🔔` сам настраивает свой Telegram Chat ID, фильтры событий, категорий и отслеживаемых ID.
  * Админ задаёт ссылку на Telegram-бота и **матрицу обязательных уведомлений по ролям** (`mandatoryNotifications`) — модераторы гарантированно получают алерты и в Telegram, и в расширении Chrome.
  * 3-уровневая защита от дублей гарантирует, что старые уведомления никогда не придут повторно.
* **Агрегатор любых сторонних чёрных списков:** в панели управления можно подключать любое количество внешних баз (`.txt`, `.csv`, `.json`, GitHub `blob/`). В разделе **🌐 Внешние базы** каждая база свёрнута по умолчанию и мгновенно раскрывается при клике или поиске.
* **Строгий дизайн Enterprise Security Console (Obsidian/Zinc):** единый тёмный стиль и SVG-иконки на веб-портале, в Telegram Mini App и в расширении Chrome, полная адаптивность под любые экраны (320px–2560px) и встроенный просмотр API-фидов.
* **Telegram OIDC Login (Client ID/Secret + PKCE + JWKS) и объединение аккаунтов:** опциональный вход через Telegram и Mini App с бесплатным деплоем на Vercel / Render (0 ₽ без карты) и безопасной привязкой к GitHub (`data/links.json`) для наследования ролей.
* **Приватность команды, гранулярные права и система заявок:** состав ролей скрыт от гостей; авторизованные участники могут подавать заявки на роли и сторонние списки; доступ к просмотру, одобрению и уведомлениям о входящих заявках выдаётся отдельными правами в конструкторе ролей.
* **Гибкий конструктор ролей и делегирование прав:** неограниченное число ролей с настраиваемым весом голоса `+N`, правами на баны, категории, внешние списки, настройки и выдачу конкретных ролей.

---

## Расширение Chrome v6.7.26

* **Hover-подсветка в реальном времени:** подсвечивает забаненные Email и `@username` на любых сайтах (почта, биллинги, админ-панели) и добавляет бейдж в шапке чата **Telegram Web**. Подробная карточка с описанием, ID, Email, голосами и кнопками появляется **только при наведении мыши** на подсвеченный элемент.
* **Криптографически подтверждённый вход через GitHub Device Flow:** нельзя вручную вписать чужой логин — расширение подтверждает реальный аккаунт GitHub, определяет вашу роль, применяет обязательные push-уведомления и синхронизирует сессию с порталом.
* **Самообновление в 1 клик из любой папки (Windows и macOS):** после разового запуска `install-autoupdate.bat` (ПК) или `install-autoupdate.command` (Mac) расширение само находит свою папку в браузере и обновляется по кнопке **«⚡ Обновить сейчас»** или автоматически в фоне.

---

<div align="center">

📘 **[Настройка без сервера (SETUP.md)](SETUP.md)** · 📱 **[Telegram Mini App / OIDC (TELEGRAM-MINIAPP.md)](TELEGRAM-MINIAPP.md)** · 🚀 **[Перенос на свой VPS в Docker (VPS-DEPLOY.md)](VPS-DEPLOY.md)**

<sub>Экосистема DonMatteo: <a href="https://reshala-app-portal.ru/">DonMatteo Shop</a> · <a href="https://github.com/DonMatteoVPN">GitHub Профиль</a> · <a href="https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist">Веб-портал</a></sub>

</div>
