<div align="center">

<img src="assets/dm-blacklist-512.png" alt="DonMatteo Eco System — VPN Blacklist" width="144" />

# DonMatteo Eco System — VPN Blacklist

**Централизованный публичный форум и глобальный чёрный список недобросовестных пользователей VPN с доказательствами в Git, голосованием сообщества, апелляциями и автоматическим объединением любых подключённых внешних чёрных списков.**

<br />

### 🌐 Открыть веб-портал и форум:
## 👉 [**donmatteovpn.github.io/DonMatteo-VPN-Blacklist ↗**](https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist)

[![Открыть портал](https://img.shields.io/badge/ОТКРЫТЬ_ФОРУМ-DonMatteo_VPN_Blacklist-ff7a18?style=for-the-badge&logo=githubpages&logoColor=white)](https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist)
[![Расширение Chrome](https://img.shields.io/badge/Расширение_Chrome-v5.2.1-10b981?style=for-the-badge&logo=googlechrome&logoColor=white)](https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip)
[![Релизы](https://img.shields.io/badge/GitHub-Releases-38bdf8?style=for-the-badge&logo=github&logoColor=white)](https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases)

</div>

---

## Подключение к VPN-боту или веб-кабинету

Оба текстовых списка формируются в оригинальном формате `<telegram_id> # <причина бана>` и **100% совместимы** с Remnawave Bedolaga Bot, Bedolaga Cabinet и RosPanel. Просто укажите нужную ссылку в `.env` бота (`BLACKLIST_GITHUB_URL`) или в настройках чёрного списка в веб-кабинете:

| Режим защиты | Что внутри | Ссылка для бота / веб-кабинета |
| --- | --- | --- |
| **Только проверенные с доказательствами** | Основной список `blacklist.txt` — только подтверждённые кейсы DonMatteo с пруфами | `https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/blob/main/blacklist.txt` |
| **Максимальный охват** | Объединённый список `blacklist-merged.txt` — DonMatteo + все подключённые внешние базы с сохранением всех причин бана (минус разбаненные по апелляции) | `https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/blob/main/feeds/blacklist-merged.txt` |

<details>
<summary>Пример конфигурации <code>.env</code> для бота</summary>

```env
# Вариант 1 — только проверенные баны с доказательствами
BLACKLIST_CHECK_ENABLED=true
BLACKLIST_GITHUB_URL=https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/blob/main/blacklist.txt

# Вариант 2 — максимальный охват (DonMatteo + все подключённые внешние базы)
BLACKLIST_CHECK_ENABLED=true
BLACKLIST_GITHUB_URL=https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/blob/main/feeds/blacklist-merged.txt
```

</details>

### Структурированный JSON API (для веб-панелей, CRM и интеграций)

> ⚠️ **Не вставляйте JSON-ссылку в `.env` бота** — для ботов используйте `.txt` ссылки из таблицы выше.

```text
https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/feeds/blacklist.json
```

Возвращает структурированный JSON со статистикой, метаданными источников (`donmatteo`, `bedolaga-dev/vpn-blacklist`), категориями, причинами бана, количеством файлов доказательств и прямыми ссылками на темы форума.

---

## Возможности портала v5.2.1

* **Вход через GitHub и гостевой режим:** при первом входе можно авторизоваться через GitHub (полный доступ: подача жалоб, апелляций, загрузка пруфов, голосование и комментарии) либо зайти как гость в режиме «только просмотр и чтение».
* **Загрузка доказательств прямо в репозиторий:** скриншоты и логи сохраняются без сторонних фотохостингов в каталог `evidence/<категория>/<TelegramID>_<@username>/` с автоматической карточкой `README.md`.
* **Гибкая система ролей и конструктор `+N` к голосу:**
  * GitHub-аккаунты младше 30 дней имеют вес `0` (защита от накрутки), обычные участники — `+1`.
  * **Модератор / Судья (`+2` к голосу)** принимает решения по банам и разбанам и может получать от админа делегированные права на выдачу конкретных ролей (например, `⭐ Верифицированный админ VPN (+3)`), создание категорий и управление настройками.
  * **Главный управляющий** видит скрытую вкладку **«Управление ролями»**, где может создавать новые роли, настраивать `+N` к голосу и назначать права прямо с сайта.
* **Автосинхронизация `BEDOLAGA-DEV/VPN-BLACKLIST`:** каждые 6 часов подтягиваются актуальные ID и оригинальные причины бана, которые отображаются в отдельном разделе форума и в объединённом фиде.
* **Вечная история в Git:** ни один кейс, отклонённая жалоба или прошлый бан после разбана не удаляются.

---

## Расширение Chrome с автообновлением

1. Скачайте свежий архив **[DonMatteo-VPN-Blacklist-Chrome.zip](https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip)** и распакуйте в постоянную папку.
2. В Chrome / Edge / Brave / Opera откройте `chrome://extensions/`, включите **Режим разработчика** и нажмите **Загрузить распакованное расширение**.
3. **Как работает:** каждые 15 минут расширение само обновляет локальную базу (DonMatteo + `BEDOLAGA-DEV`), автоматически подсвечивает нарушителей в **Telegram Web** (`web.telegram.org`) с причиной бана и поддерживает **автоматическое самообновление в 1 клик прямо из popup** (после разового запуска `install-autoupdate.bat` без прав админа расширение само скачивает архив с GitHub, обновляет файлы и перезапускается — по кнопке **«⚡ Обновить сейчас»** или полностью автоматически в фоне).

---

<div align="center">

<sub>Экосистема DonMatteo: <a href="https://reshala-app-portal.ru/">DonMatteo Shop (автоустановщики)</a> · <a href="https://github.com/DonMatteoVPN">GitHub Профиль</a> · <a href="SETUP.md">Инструкция развёртывания</a></sub>

</div>
