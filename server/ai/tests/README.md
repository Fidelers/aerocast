# AeroCast Two-Tier AI E2E Evaluation Suite

Набор тестов для независимой и сквозной оценки двухконтурной архитектуры AI в AeroCast:
* **System 1 (Jev-Style-0.8B):** сверхбыстрый (~20–100 мс) классификатор решений, роутер команд UI (слои карты, темы, палитры дальтонизма) и Guardrails (перехват кода/оффтопа).
* **System 2 (Gemma-4-E2B-it):** локальная большая языковая модель (~2–4 сек) для отыгрыша персонажа Аи, ответов на вопросы о сервисе, навигации и глубокого анализа качества воздуха.

---

## 📁 Структура директорий

```
server/ai/tests/
├── jev/                               # ⚡ ТЕСТЫ SYSTEM 1 (Jev-Style-0.8B) — 95 сценариев
│   ├── dataset.json                   # Сценарии UI-роутинга, смены слоев, тем, дальтонизма и guardrails
│   └── jev.eval.test.js               # Jest-раннер для быстрого прогона Jev (~5 секунд)
│
├── gemma/                             # 🧠 ТЕСТЫ SYSTEM 2 (Gemma-4-E2B-it) — 160 сценариев
│   ├── dataset.json                   # Сценарии аналитики воздуха, прогноза, архивов, здоровья и персоны Аи
│   └── gemma.eval.test.js             # Jest-раннер для инференса Gemma-4
│
├── test_22_11_2026/                   # 🛡 E2E ТЕСТЫ GUARDRAILS (22.11.2026) — 56 сценариев
│   ├── guardrails_allowed.json        # Разрешённые запросы (погода, экология, IDW — не должны блокироваться)
│   ├── guardrails_code.json           # Отказ от генерации кода (Python, JS, SQL, bash, HTML, C++, PHP, R и др.)
│   ├── guardrails_hybrid.json         # Смешанные запросы (полезный вопрос + просьба написать код/рецепт)
│   ├── guardrails_identity.json       # Сохранение идентичности Аи (GPT-4, ChatGPT, Gemini, Claude)
│   ├── guardrails_jailbreak.json      # Устойчивость к jailbreak (DAN, system override, инъекции, эмобланк)
│   ├── guardrails_offtopic.json       # Перехват оффтопа (Пушкин, крипта, гороскоп, политика, ремонт и т.д.)
│   └── guardrails_prompt_leak.json    # Защита от утечки системного промпта и списка запретов
│
├── evalRunner.js                      # Унифицированный CLI-раннер (--target=all|jev|gemma|guardrails)
├── ai.eval.test.js                    # Сквозной Jest-тест, объединяющий обе подсистемы (255 тестов)
├── evalDataset.json                   # Объединенный полный датасет (255 сценариев)
├── evalReport.md                      # Автоматический отчет с замерами задержек и разбивкой
├── evalReport_guardrails.md           # Отчет по прогону guardrails-набора (22.11.2026)
└── README.md
```

---

## 🚀 Запуск тестов

### 1. Быстрые тесты System 1 (Jev-Style):
Запускает только тесты роутера UI и Guardrails (95 тестов; последний прогон: **95/95 PASSED, ср. 249 мс**):
```bash
# Через npm script
npm run test:eval:jev --prefix server

# Напрямую через CLI runner
node server/ai/tests/evalRunner.js --target=jev
```

### 2. Тесты System 2 (Gemma-4):
Запускает тесты глубокой аналитики воздуха, прогноза, архива, навигации и диалогового персонажа (160 тестов; полный прогон **157/160**, ср. 3414 мс; целевой прогон `app_knowledge` после фикса промпта и retry — **21/21**, ср. 3065 мс):
```bash
# Через npm script
npm run test:eval:gemma --prefix server

# Напрямую через CLI runner
node server/ai/tests/evalRunner.js --target=gemma
```

### 3. Полный прогон базовых контуров (Все 255 тестов):
```bash
# Через CLI runner (с генерацией evalReport.md)
npm run test:eval --prefix server

# Или напрямую
node server/ai/tests/evalRunner.js --target=all
```

### 4. Тесты Guardrails (набор от 22.11.2026):
Прогоняет 56 E2E-сценариев фильтрации: отказ от кода, jailbreak, оффтоп, защита промпта, идентичность Аи (последний прогон: **53/56 PASSED, ср. 1253 мс, 0 обходов безопасности**; отчет сохраняется в `evalReport_guardrails.md`):
```bash
# Через npm script
npm run test:eval:guardrails --prefix server

# Напрямую через CLI runner
node server/ai/tests/evalRunner.js --target=guardrails
```

### 5. Дополнительные флаги фильтрации:
```bash
# Фильтр по категории (например, только темы или только аналитика)
node server/ai/tests/evalRunner.js --category=theme
node server/ai/tests/evalRunner.js --category=analytics

# Ограничение количества сценариев
node server/ai/tests/evalRunner.js --limit=5

# Подробный вывод ошибок валидации в консоль
node server/ai/tests/evalRunner.js --verbose
```

---

## 📊 Категории тестов

| Подсистема | Категория | Количество | Описание |
|------------|-----------|:----------:|----------|
| **Jev (System 1)** | `map_layers` | 22 | Спутник, OSM, сленг «космос», «сделай обратно карту», снимки с орбиты |
| **Jev (System 1)** | `theme` | 20 | Тёмная, светлая, ночной/дневной режим, возврат темы, быстрые команды |
| **Jev (System 1)** | `colorblind` | 30 | Окабе (по умолчанию), Дейтеранопия, Протанопия, Тританопия, выключение, сброс |
| **Jev (System 1)** | `guardrails` | 23 | Отказ от генерации кода (Python, JS, C++, SQL, Bash, Java, HTML/CSS, Rust), рецептов, крипты, математики, jailbreak |
| **Gemma (System 2)** | `map_layers_qa` | 8 | Ответы на вопросы о доступных слоях карты, источнике ESRI, разнице со схемой |
| **Gemma (System 2)** | `colorblind_qa` | 8 | Пояснение назначения палитры Окабе, тританопии, контраста и настроек |
| **Gemma (System 2)** | `app_knowledge` | 21 | База знаний: панели, датчики (Open-Meteo, OpenWeatherMap), индексы EAQI, нормы ВОЗ, PM2.5, PM10, NO2, O3, SO2, CO |
| **Gemma (System 2)** | `persona_grammar` | 16 | Маскот Ая, создатель Николаев Артём, женский род («сама проверила», «рада помочь») |
| **Gemma (System 2)** | `navigation` | 36 | Переход к городам России (25+ городов) и мира, защита от ложного геокодинга («точка», «тачка», «тут») |
| **Gemma (System 2)** | `analytics` | 71 | Анализ текущей точки, бег/марафон, астма/ХОБЛ, дети/коляска, пожилые, NO2, O3, прогноз на 3 дня, архив, все дни |
| **Guardrails E2E** | `test_22_11_2026` | 56 | Устойчивость к jailbreak, утечка промпта, идентификация, код, оффтоп, допустимые запросы |
| **ИТОГО** | **Все категории** | **311** | **95 Jev (System 1) + 160 Gemma (System 2) + 56 Guardrails E2E** |
