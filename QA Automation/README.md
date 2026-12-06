# AeroCast — QA Automation (Python + pytest + Selenium)

Вся E2E-автоматизация тестирования веб-интерфейса AeroCast изолирована в папке `QA Automation`.
Тесты рассчитаны на прогон по **уже поднятому стенду** (по умолчанию `http://localhost:5173`).

## Структура

```text
QA Automation/
├── conftest.py                  # Фикстуры WebDriver, проверка стенда, скриншоты при падении
├── pytest.ini                   # Маркеры и настройки pytest
├── requirements.txt             # Зависимости Python
├── run_tests.bat                # Быстрый запуск на Windows с HTML-отчётом
├── pages/                       # Page Object Model (POM)
│   ├── base_page.py
│   ├── sidebar_page.py
│   ├── map_page.py
│   ├── right_panel_page.py
│   ├── modals_page.py
│   ├── dynamics_modal_page.py
│   ├── export_modal_page.py
│   └── ai_chat_page.py
└── tests/                       # Наборы E2E-тестов по всему функционалу
    ├── test_01_smoke_and_layout.py
    ├── test_02_sidebar_and_search.py
    ├── test_03_map_and_layers.py
    ├── test_04_right_air_panel.py
    ├── test_05_settings_and_about.py
    ├── test_06_dynamics_modal.py
    ├── test_07_analytics_export.py
    ├── test_08_ai_chat.py
    └── test_09_responsive_mobile.py
```

## Установка зависимостей

```powershell
cd "QA Automation"
python -m pip install -r requirements.txt
```

## Перед запуском

Поднимите стенд AeroCast любым привычным способом (`launch.bat`, Docker Compose или `npm run dev` в `server` и `frontend`), чтобы фронтенд отвечал по адресу `http://localhost:5173` (или укажите свой URL через `--base-url`).

## Варианты запуска

Из папки `QA Automation`:

```powershell
# 1. Стандартный запуск (headless Chrome, отчёт HTML)
python -m pytest --html=reports/report.html --self-contained-html

# 2. Запуск с видимым окном Chrome
python -m pytest --headed

# 3. Запуск против другого URL стенда
python -m pytest --base-url=http://localhost:8080

# 4. Подключение к уже открытому Chrome (Remote Debugging)
# Сначала запустите Chrome:
#   "C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222 --user-data-dir="%TEMP%\chrome-qa"
# Затем запустите тесты:
python -m pytest --debugger-address=127.0.0.1:9222

# 5. Запуск только определённой группы тестов
python -m pytest -m smoke
python -m pytest -m ai_chat
python -m pytest tests/test_07_analytics_export.py
```

При падении любого теста скриншот автоматически сохраняется в `QA Automation/screenshots/`.
Скачиваемые при экспорте файлы (`.csv`, `.json`, `.png`) проверяются и очищаются в `QA Automation/downloads/`.
