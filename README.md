<div align="center">

<img src="assets/dm-blacklist-512.png" alt="DonMatteo Eco System — VPN Blacklist" width="160" />

# DonMatteo Eco System — VPN Blacklist

**Централизованный многостраничный реестр недобросовестных пользователей VPN с хранением доказательств в репозитории, голосованием сообщества, апелляциями, управлением ролями и автосинхронизацией с `BEDOLAGA-DEV/VPN-BLACKLIST`.**

[![Portal](https://img.shields.io/badge/Веб--Портал-Открыть_Реестр-2ee59d?style=for-the-badge)](https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist)
[![Extension](https://img.shields.io/badge/Расширение_Chrome-Скачать_ZIP-a855f7?style=for-the-badge)](https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip)
[![Shop](https://img.shields.io/badge/DonMatteo_Shop-Лицензии_на_Автоустановщики-ff6b00?style=for-the-badge)](https://reshala-app-portal.ru/)
[![Ecosystem](https://img.shields.io/badge/GitHub-Профиль_Экосистемы-38bdf8?style=for-the-badge)](https://github.com/DonMatteoVPN)

</div>

---

## Возможности сервиса

* **Многостраничный портал с отдельными карточками досье** — полноценная навигация по разделам («Реестр», «База BEDOLAGA-DEV», «Подача жалобы / апелляции», «Подключение», «Правила и Роли») и отдельная страница на каждого пользователя (`#/case/<ID>`).
* **Загрузка доказательств напрямую в репозиторий без сторонних сервисов** — скриншоты и логи автоматически сохраняются в структурированные папки `evidence/<категория>/<TelegramID>_<@username>/` с автогенерируемым `README.md` и просмотром на сайте в полноэкранном лайтбоксе.
* **Управление ролями прямо с сайта** — главный управляющий может назначать верифицированных админов VPN (голос `×3`) и новых управляющих прямо из интерфейса портала.
* **Отдельный блок `BEDOLAGA-DEV/VPN-BLACKLIST`** — внешний чёрный список автоматически проверяется и обновляется каждые 6 часов, выводится в отдельном разделе портала и везде помечен как **«Бан из `BEDOLAGA-DEV/VPN-BLACKLIST`»**.

---

## Быстрое подключение к вашему VPN-боту (`.env`)

### Вариант 1 — Только проверенные баны DonMatteo с доказательствами
```env
BLACKLIST_CHECK_ENABLED=true
BLACKLIST_GITHUB_URL=https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/blob/main/blacklist.txt
```

### Вариант 2 — Объединённый список (DonMatteo + `BEDOLAGA-DEV/VPN-BLACKLIST`)
```env
BLACKLIST_CHECK_ENABLED=true
BLACKLIST_GITHUB_URL=https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/blob/main/feeds/blacklist-merged.txt
```

### JSON-фид с пометкой источника каждого бана
```
https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/feeds/blacklist.json
```

---

## Экосистема DonMatteo Eco System

| Ресурс | Что внутри | Ссылка |
| --- | --- | --- |
| **DonMatteo Shop** | Лицензии на автоустановщики под оригинальные сборки Remnawave, VPN-ноды, Telegram-бота, веб-кабинет и форки: наши разработки для полной автоматической установки и настройки серверов под продакшен. | [**reshala-app-portal.ru ↗**](https://reshala-app-portal.ru/) |
| **Профиль экосистемы на GitHub** | Автоустановщики под оригинальные сборки и форки, независимые Go-агенты (Panel · Node · Bot), мониторинг и релизы | [**github.com/DonMatteoVPN ↗**](https://github.com/DonMatteoVPN) |

---

<div align="center">

Пошаговая инструкция запуска и настройки → **[SETUP.md](SETUP.md)**

**DonMatteo Eco System** · [DonMatteo Shop](https://reshala-app-portal.ru/) · [GitHub Профиль Экосистемы](https://github.com/DonMatteoVPN)

</div>
