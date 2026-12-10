<div align="center">

<img src="assets/dm-blacklist-512.png" alt="DonMatteo Eco System — VPN Blacklist" width="160" />

# DonMatteo Eco System — VPN Blacklist

**Централизованный глобальный чёрный список VPN с доказательствами, голосованием сообщества, апелляциями, вечной историей и автосинхронизацией с `BEDOLAGA-DEV/VPN-BLACKLIST`.**

[![Portal](https://img.shields.io/badge/Веб--Портал-Открыть_Реестр-2ee59d?style=for-the-badge)](https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist)
[![Extension](https://img.shields.io/badge/Расширение_Chrome-Скачать_ZIP-a855f7?style=for-the-badge)](https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip)
[![Shop](https://img.shields.io/badge/DonMatteo_Shop-Лицензии_на_Автоустановщики-ff6b00?style=for-the-badge)](https://reshala-app-portal.ru/)
[![Ecosystem](https://img.shields.io/badge/GitHub-Профиль_Экосистемы-38bdf8?style=for-the-badge)](https://github.com/DonMatteoVPN)

</div>

---

## Возможности сервиса

* **Только обоснованные баны** — каждая заявка в реестре DonMatteo сопровождается описанием и скриншотами/ссылками на доказательства.
* **Демократическое голосование без ожидания управляющего** — участники голосуют прямо на портале через GitHub; авто-судья (GitHub Actions) сам выносит вердикт по кворуму.
* **Анти-фрод защита** — GitHub-аккаунты младше 30 дней имеют вес `0`, участники сообщества — `×1`, верифицированные админы VPN — `×3`, главный управляющий — право мгновенного решения.
* **Отдельный блок `BEDOLAGA-DEV/VPN-BLACKLIST`** — внешний чёрный список автоматически проверяется и обновляется каждые 6 часов, выводится в отдельном разделе портала и везде помечен как **«Бан из `BEDOLAGA-DEV/VPN-BLACKLIST`»**.
* **Апелляции и неизменяемая история** — ничего не удаляется: все отклонённые жалобы, прошлые баны и разбаны навсегда сохраняются в `data/cases/`.

---

## Быстрое подключение к вашему VPN-боту (`.env`)

Полная совместимость с форматом `BEDOLAGA-DEV/VPN-BLACKLIST` (Remnawave Bedolaga Bot, Bedolaga Cabinet, RosPanel).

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

## Расширение для браузера (Chrome / Edge / Brave / Opera)

1. Скачайте **[DonMatteo-VPN-Blacklist-Chrome.zip](https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip)**.
2. Распакуйте и загрузите через `chrome://extensions/` (**Режим разработчика** → **Загрузить распакованное расширение**).
3. Проверяйте Telegram ID в 1 клик из панели браузера и получайте авто-предупреждения прямо в **Telegram Web** (`web.telegram.org`) с указанием источника бана.

---

## Экосистема DonMatteo Eco System

| Ресурс | Что внутри | Ссылка |
| --- | --- | --- |
| **DonMatteo Shop** | Лицензии на автоустановщики под оригинальные сборки Remnawave, VPN-ноды, Telegram-бота, веб-кабинет и форки: наши разработки для полной автоматической установки и настройки серверов под продакшен. | [**reshala-app-portal.ru ↗**](https://reshala-app-portal.ru/) |
| **Профиль экосистемы на GitHub** | Автоустановщики под оригинальные сборки и форки, независимые Go-агенты (Panel · Node · Bot), мониторинг и релизы | [**github.com/DonMatteoVPN ↗**](https://github.com/DonMatteoVPN) |

---

<div align="center">

Пошаговая инструкция запуска для владельца → **[SETUP.md](SETUP.md)**

**DonMatteo Eco System** · [DonMatteo Shop](https://reshala-app-portal.ru/) · [GitHub Профиль Экосистемы](https://github.com/DonMatteoVPN)

</div>
