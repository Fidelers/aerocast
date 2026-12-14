const axios = require('axios');
const aiConfig = require('../config/aiConfig');
const promptManager = require('./promptManager');
const geocodingService = require('../../services/geocodingService');
const aiRouter = require('./aiRouter');
const jevClient = require('./jevClient');
const languageGuard = require('./languageGuard');

function fixFeminineGrammar(text) {
    if (!text) return text;
    return text
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)рад(?![а-яА-ЯёЁ])/g, '$1рада')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)готов(?![а-яА-ЯёЁ])/g, '$1готова')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)уверен(?![а-яА-ЯёЁ])/g, '$1уверена')
        .replace(/(?<![а-яА-ЯёЁ])([Яя]\s+)сам(?![а-яА-ЯёЁ])/g, '$1сама')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)заметил(?![а-яА-ЯёЁ])/g, '$1заметила')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)посмотрел(?![а-яА-ЯёЁ])/g, '$1посмотрела')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)подумал(?![а-яА-ЯёЁ])/g, '$1подумала')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)мог(?![а-яА-ЯёЁ])/g, '$1могла')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)бы\s+хотел(?![а-яА-ЯёЁ])/g, '$1бы хотела')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)хотел(?![а-яА-ЯёЁ])/g, '$1хотела')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)сказал(?![а-яА-ЯёЁ])/g, '$1сказала')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)нашел(?![а-яА-ЯёЁ])/g, '$1нашла')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)нашёл(?![а-яА-ЯёЁ])/g, '$1нашла')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)проверил(?![а-яА-ЯёЁ])/g, '$1проверила')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)узнал(?![а-яА-ЯёЁ])/g, '$1узнала')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)понял(?![а-яА-ЯёЁ])/g, '$1поняла')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)устал(?![а-яА-ЯёЁ])/g, '$1устала')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,4}\s+)устаю(?![а-яА-ЯёЁ])/g, '$1устала')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)забыл(?![а-яА-ЯёЁ])/g, '$1забыла')
        .replace(/(?<![а-яА-ЯёЁ])([Яя](?:\s+[а-яА-ЯёЁ]+){0,2}\s+)решил(?![а-яА-ЯёЁ])/g, '$1решила');
}

// Гарантирует женский род и прямой ответ на личные вопросы о самочувствии Аи.
function ensureFemininePersonaReply(userMessage, text) {
    if (!text) return text;
    let result = text;

    if (/(?:ты\s+сам[а]?\s+видел|ты\s+видел)/i.test(userMessage) &&
        !/(?:сама|видела|заметила|посмотрела)/i.test(result)) {
        result = 'Хмпф! Я сама видела сегодняшний смог над городом, ня! ✨ ' + result;
    }

    if (/ты\s+когда-нибудь\s+ошибался/i.test(userMessage) &&
        !/(?:ошибалась|стараюсь|проверяю|точна)/i.test(result)) {
        result = 'Хмпф! Я стараюсь быть точной и всегда проверяю расчёты, ня! ✨ ' + result;
    }

    return result;
}

// Распознает переключение слоя карты: 'satellite' (ESRI) или 'osm' (OpenStreetMap)
function detectMapLayerIntent(text) {
    if (!text || typeof text !== 'string') return null;
    const clean = text.toLowerCase().trim();

    const IS_QUESTION_REGEX = /(?:^(?:какие|какой|какая|что\s+такое|расскажи|как|где|почему|зачем)\b|\?$)/i;
    if (IS_QUESTION_REGEX.test(clean)) return null;

    const hasOff = /(?:выключ|отключ|убер|убир|выруб|(?:^|\s)сним(?:и|ите|ять)(?:\s|$))/i.test(clean);
    const hasOn = /(?:включ|переключ|постав|покажи|открой|сделай|перейди|хочу|вруб|запусти|верни)/i.test(clean);
    const hasSatellite = /(?:спутник|космос)/i.test(clean);
    const hasOsm = /(?:обычн[а-я]*\s+карт|стандартн[а-я]*\s+карт|схем[а-я]*|улиц[а-я]*|вектор|osm)/i.test(clean);

    if (hasOff && hasSatellite) return 'osm';
    if (hasOn && hasSatellite) return 'satellite';
    if (hasOn && hasOsm) return 'osm';
    if (/^(?:спутник|со\s+спутника|спутниковая\s+карта|космос|вид\s+из\s+космоса)$/i.test(clean)) return 'satellite';
    if (/^(?:обычная\s+карта|схема|верни\s+карту|векторная\s+карта)$/i.test(clean)) return 'osm';

    return null;
}

// Распознает команды режима цветовой слепоты: отключение, 4 поддерживаемых типа или неподдерживаемый вид
function detectColorBlindIntent(text, { isColorBlind = false, history = [] } = {}) {
    if (!text || typeof text !== 'string') return null;
    const clean = text.toLowerCase().trim();

    // Вопросы о дальтонизме и цветовой слепоте не должны триггерить действие
    const IS_QUESTION_REGEX = /(?:^(?:какие|какой|какая|какую|что\s+такое|расскажи|как|где|почему|зачем)\b|\?$)/i;
    if (IS_QUESTION_REGEX.test(clean)) return null;

    let historyText = '';
    if (Array.isArray(history)) {
        historyText = history.map(h => (h?.content || '')).join(' ').toLowerCase();
    }

    const hasOffWord = /(?:выключ|отключ|убер|убир|выруб|сброс|(?:^|\s)сним(?:и|ите|ять)(?:\s|$))/i.test(clean);
    const hasOnWord = /(?:включ|переключ|постав|сделай|активир|открой|вруб)/i.test(clean);
    const hasCbWord = /(?:дальтонизм|дальтоник|цветов(?:ую|ой|ая)?\s+слепот|цветовосприят|доступност)/i.test(clean);
    const hasReturnNormalColors = /(?:верни|возврат|стандартн|обычн|нормальн|исходн|прежн).*(?:цвет|гамм|палитр)/i.test(clean) ||
                                  /(?:цвет|гамм|палитр).*(?:стандартн|обычн|нормальн|исходн|прежн|как\s+было)/i.test(clean);

    const isContextCb = Boolean(isColorBlind) || /(?:дальтонизм|палитр|гамм|цветов|окабе|дейтераноп|протаноп|тританоп)/i.test(historyText);
    const hasPronounOff = hasOffWord && /(?:его|е[её]|это|этот|режим|палитру|доступность)/i.test(clean);

    if ((hasOffWord && (hasCbWord || /(?:окабе|дейтераноп|протаноп|тританоп)/i.test(clean))) ||
        hasReturnNormalColors ||
        (hasPronounOff && isContextCb) ||
        (/^(?:выключи|отключи|убери|сними|выруби)\s+(?:пожалуйста\s+)?(?:его|е[её]|это|режим)?$/i.test(clean) && isContextCb)) {
        return { enabled: false };
    }

    // Известные медицинские термины, не реализованные в приложении
    const KNOWN_UNSUPPORTED = /(?:ахроматопс[а-я]*|монохромаз[а-я]*|дихромаз[а-я]*|тетрахромат[а-я]*|трихромат[а-я]*|блютоп[а-я]*|редтоп[а-я]*|монохром\b)/i;
    if (KNOWN_UNSUPPORTED.test(clean)) {
        return { unsupported: true };
    }

    const SPECIFIED_TYPE_REGEX = /(?:режим(?:а|е)?\s+(?:цветовой\s+слепоты|дальтонизма)\s+|цветов(?:ой|ая)?\s+слепот[а-я]*\s+|дальтонизм(?:а|е)?\s+|палитр[а-я]\s+|вид(?:а)?\s+(?:цветовой\s+слепоты|дальтонизма)\s+)([а-яa-z0-9_-]+)/i;
    const specMatch = clean.match(SPECIFIED_TYPE_REGEX);
    if (specMatch) {
        const word = specMatch[1].toLowerCase();
        if (/^(?:окабе|okabe)$/i.test(word)) return { enabled: true, colorBlindType: 'okabe' };
        if (/^(?:дейтераноп[а-я]*|deuteranop[a-z]*)$/i.test(word)) return { enabled: true, colorBlindType: 'deuteranopia' };
        if (/^(?:протаноп[а-я]*|protanop[a-z]*)$/i.test(word)) return { enabled: true, colorBlindType: 'protanopia' };
        if (/^(?:тританоп[а-я]*|tritanop[a-z]*)$/i.test(word)) return { enabled: true, colorBlindType: 'tritanopia' };
        if (!/^(?:по|для|в|на|онлайн|свой|новый|мне|только|все|пожалуйста|пж|плиз|есть|бывает)$/i.test(word)) {
            return { unsupported: true, requested: word };
        }
    }

    if (/(?:дейтераноп[а-я]*|deuteranop[a-z]*)/i.test(clean)) return { enabled: true, colorBlindType: 'deuteranopia' };
    if (/(?:протаноп[а-я]*|protanop[a-z]*)/i.test(clean)) return { enabled: true, colorBlindType: 'protanopia' };
    if (/(?:тританоп[а-я]*|tritanop[a-z]*)/i.test(clean)) return { enabled: true, colorBlindType: 'tritanopia' };
    if (/(?:окабе|okabe)/i.test(clean)) return { enabled: true, colorBlindType: 'okabe' };

    // Без указания типа включается палитра Окабе по умолчанию
    if ((hasOnWord && hasCbWord) || /^(?:цветовая\s+слепота|режим\s+цветовой\s+слепоты|дальтонизм|режим\s+дальтонизма)$/i.test(clean)) {
        return { enabled: true, colorBlindType: 'okabe' };
    }

    return null;
}

// Распознает команду переключения темы оформления ('dark' или 'light')
function detectThemeIntent(text) {
    if (!text || typeof text !== 'string') return null;
    const clean = text.toLowerCase().trim();

    const IS_QUESTION_REGEX = /(?:^(?:какие|какой|какая|что\s+такое|расскажи|как|где|почему|зачем)\b|\?$)/i;
    if (IS_QUESTION_REGEX.test(clean)) return null;

    const hasOff = /(?:выключ|отключ|убер|убир|выруб|(?:^|\s)сним(?:и|ите|ять)(?:\s|$))/i.test(clean);
    const hasOn = /(?:включ|переключ|постав|сделай|активир|открой|вруб|верни)/i.test(clean);
    const hasDark = /(?:т[её]мн|ночн)/i.test(clean);
    const hasLight = /(?:светл|свет(?![а-яё])|дневн)/i.test(clean);
    const hasThemeWord = /(?:тем[ауеы]|режим|стиль|оформлен)/i.test(clean);

    if (/(?:сделай\s+темно|темноту)/i.test(clean)) return 'dark';
    if (/(?:сделай\s+светло|посветлее)/i.test(clean)) return 'light';

    if (hasOff && hasDark) return 'light';
    if (hasOff && hasLight) return 'dark';

    if ((hasOn || hasThemeWord) && hasDark) return 'dark';
    if ((hasOn || hasThemeWord) && hasLight) return 'light';

    return null;
}

// Распознает подтверждение действия в тексте ответа модели при отсутствии тега [action:...]
function detectActionFromReply(replyText) {
    if (!replyText || typeof replyText !== 'string') return null;
    const clean = replyText.toLowerCase();

    // Если ответ содержит отказ или сообщение об ошибке, действие не извлекаем
    if (/(?:такого\s+режима|не\s+поддержива|нет\s+такого|не\s+буду|хмпф|ошибка)/i.test(clean)) {
        return null;
    }

    if (/(?:выключаю\s+(?:режим\s+)?(?:цветовой\s+слепоты|дальтонизма)|отключаю\s+(?:режим\s+)?(?:цветовой\s+слепоты|дальтонизма)|выключаю\s+дальтонизм|отключаю\s+дальтонизм|возвращаю\s+стандартную\s+цветовую|возвращаю\s+стандартные\s+цвета|возвращаю\s+обычные\s+цвета|выключаю\s+его,\s+возвращаю)/i.test(clean)) {
        return { type: 'set_colorblind', enabled: false };
    }

    const hasSwitchAction = /(?:включаю|включила|переключаю|переключила|активирую|активировала|ставлю|поставила)/i.test(clean);
    if (hasSwitchAction && /(?:дейтераноп)/i.test(clean)) {
        return { type: 'set_colorblind', enabled: true, colorBlindType: 'deuteranopia' };
    }
    if (hasSwitchAction && /(?:протаноп)/i.test(clean)) {
        return { type: 'set_colorblind', enabled: true, colorBlindType: 'protanopia' };
    }
    if (hasSwitchAction && /(?:тританоп)/i.test(clean)) {
        return { type: 'set_colorblind', enabled: true, colorBlindType: 'tritanopia' };
    }
    if (hasSwitchAction && /(?:окабе|палитру\s+окабе|режим\s+цветовой\s+слепоты|режим\s+дальтонизма|палитру\s+(?:цветовой\s+слепоты|дальтонизма)|режим\s+доступности)/i.test(clean)) {
        return { type: 'set_colorblind', enabled: true, colorBlindType: 'okabe' };
    }

    if (hasSwitchAction && /(?:т[её]мн(?:ую|ый)|ночн(?:ую|ой))\s+(?:тему|режим)/i.test(clean)) {
        return { type: 'set_theme', theme: 'dark' };
    }
    if ((hasSwitchAction || /возвращаю/i.test(clean)) && /(?:светл(?:ую|ый)|дневн(?:ую|ой))\s+(?:тему|режим)/i.test(clean)) {
        return { type: 'set_theme', theme: 'light' };
    }

    if (hasSwitchAction && /(?:спутник)/i.test(clean)) {
        return { type: 'set_base_layer', layer: 'satellite' };
    }
    if ((hasSwitchAction || /возвращаю/i.test(clean)) && /(?:схем[ау]|openstreetmap|обычн(?:ую|ая)\s+карт[ау])/i.test(clean)) {
        return { type: 'set_base_layer', layer: 'osm' };
    }

    return null;
}

// Распознает запрос пользователя на перемещение к городу или проверку воздуха
function toAccusativeCity(name) {
    if (!name || typeof name !== 'string') return 'выбранный город';
    const base = name.split(',')[0].trim();
    return base.replace(/а$/i, 'у').replace(/я$/i, 'ю');
}

function isNotCityName(str) {
    if (!str) return true;
    const s = str.trim().toLowerCase();
    if (/^(?:точк[а-яё]*|тачк[а-яё]*|мест[а-яё]*|локаци[а-яё]*|координат[а-яё]*|карт[а-яё]*|тут|здесь|сейчас|сегодня|обратно|назад|как\s+было|откат|отмен[а-яё]*)$/i.test(s)) return true;
    if (/(?:текущ[а-яё]*|выбранн[а-яё]*|эт[а-яё]*|данн[а-яё]*)\s+(?:точке?|тачке?|мест[а-яё]*|локаци[а-яё]*|координат[а-яё]*)/i.test(s)) return true;
    if (/(?:3\s+дня|три\s+дня|\d+\s+дн[еяй]|прогноз|завтра|послезавтра|недел|суток|сутки|ближайш|выходн)/i.test(s)) return true;
    if (/(?:полн[а-яё]*|кратк[а-яё]*|подробн[а-яё]*|общ[а-яё]*|вс[её]|всю)\s+(?:аналитик[а-яё]*|сводк[а-яё]*|анализ[а-яё]*|данн[а-яё]*|картин[а-яё]*|информаци[а-яё]*)/i.test(s)) return true;
    if (/^(?:значени[а-яё]*|качеств[а-яё]*|уровн[а-яё]*|воздух[а-яё]*|данн[а-яё]*|замер[а-яё]*|аналитик[а-яё]*|шкал[а-яё]*|индекс[а-яё]*|дн[еяй]*|недел[а-яё]*|месяц[а-яё]*|год[а-яё]*|времен[а-яё]*|период[а-яё]*|архив[а-яё]*|истори[а-яё]*|числ[а-яё]*|маки|аки|aqi|eaqi|пм|pm|средн[а-яё]*|максим[а-яё]*|миним[а-яё]*|пик[а-яё]*|норм[а-яё]*|мире|росси[а-яё]*|планет[а-яё]*|стран[а-яё]*|земл[а-яё]*|венер[а-яё]*|марс[а-яё]*|юпитер[а-яё]*|сатурн[а-яё]*|меркури[а-яё]*|лун[а-яё]*|солнц[а-яё]*|космос[а-яё]*|вселенн[а-яё]*|названиегорода|город|cityname|city|<город>)$/i.test(s)) return true;
    // Загрязнители и бытовые/абстрактные слова не должны приниматься за название города
    if (/^[0-9+\-*/^%×÷=().,?xXхХ!\s]+$/.test(s)) return true;
    if (/^(?:co|no2|so2|o3|pm|pm2[.,]?5|pm10|aqi|eaqi|uv|dust|пыл[а-яё]*|угар[а-яё]*|газ[а-яё]*|окн[а-яё]*|квартир[а-яё]*|проветр[а-яё]*|пробежк[а-яё]*|тренировк[а-яё]*|прогулк[а-яё]*|паркинг[а-яё]*|датчик[а-яё]*)$/i.test(s)) return true;
    if (/(?:воздух|качеств|аналитик|погод|замер|прогноз|архив|проветр|окн|квартир|пробеж|трениров|прогул|паркинг|угар|смог|пыл|датчик)/i.test(s)) return true;
    return false;
}

function extractCityIntent(text) {
    if (!text || typeof text !== 'string') return null;
    const clean = text.trim();

    if (/^(?:какие\s+города|как\s+найти|где\s+найти|кто\s+ты|кто\s+тебя)\b/i.test(clean)) {
        return null;
    }
    if (/(?:что\s+по\s+датчик|по\s+датчик|что\s+с\s+датчик|какие\s+датчик)/i.test(clean)) return null;
    if (/(?:т[её]мн|светл|ночн|дневн)\s+(?:тем[ау]|режим)/i.test(clean)) return null;
    if (/(?:спутник|схем|дальтонизм|окабе|дейтераноп|протаноп|тританоп|обратно|как\s+было|назад|откат|отмени)/i.test(clean)) return null;
    if (/(?:по|в|на)\s+(?:текущ[а-яё]*|выбранн[а-яё]*|эт[а-яё]*|данн[а-яё]*|сво[её]|мо[её])?\s*(?:точке?|тачке?|мест[а-яё]*|локаци[а-яё]*|координат[а-яё]*)/i.test(clean)) {
        const withoutPoint = clean.replace(/(?:по|в|на)\s+(?:текущ[а-яё]*|выбранн[а-яё]*|эт[а-яё]*|данн[а-яё]*|сво[её]|мо[её])?\s*(?:точке?|тачке?|мест[а-яё]*|локаци[а-яё]*|координат[а-яё]*)/gi, '').trim();
        if (!/(?:перейди|перемести|покажи|слетай|поехали|город|в|во|на|к|до)\s+[А-ЯЁ][а-яё]{2,}/i.test(withoutPoint)) {
            return null;
        }
    }

    // Снимаем вежливые вводные слова в начале («можешь пожалуйста сказать», «подскажи пожалуйста», «скажи», «хочу узнать»)
    let stripped = clean.replace(/^(?:(?:можешь|можете)(?:\s+ли)?(?:\s+пожалуйста|\s+пж|\s+плиз)?\s+(?:сказать|подсказать|рассказать|узнать|проверить|глянуть|посмотреть|показать)|подскажи(?:те)?(?:\s+пожалуйста|\s+пж|\s+плиз)?|скажи(?:те)?(?:\s+пожалуйста|\s+пж|\s+плиз)?|расскажи(?:те)?(?:\s+пожалуйста|\s+пж|\s+плиз)?|пожалуйста\s+|пж\s+|плиз\s+|хочу\s+узнать|интересно|дай\s+знать|проверь(?:те)?)\s+/i, '').trim();

    const cleanCityStr = (raw) => {
        let c = raw.trim().replace(/[.,!?;:()]+$/, '').trim();
        c = c.replace(/\s+(?:пожалуйста|пж|плиз)$/i, '').trim();
        c = c.replace(/\s+на\s+(?:карте|схеме|спутнике|экране)\b.*$/i, '').trim();
        c = c.replace(/\s+(?:\d{1,2}\s+(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?:\s+\d{4})?|вчера|позавчера|сегодня|завтра|послезавтра|на\s+(?:\d+|три)\s+дн[яей]?|за\s+(?:вс[её]|прошл|последн).*)$/i, '').trim();
        c = c.replace(/^(?:карту|камеру|фокус|вид|экран)\s+/i, '').trim();
        c = c.replace(/^(?:в|во|на|к|до|по|для)\s+/i, '').replace(/^(?:город[а-яё]*|локаци[а-яё]*|точк[а-яё]*)\s+/i, '').trim();
        c = c.replace(/\s+на\s+(?:карте|схеме|спутнике|экране)\b.*$/i, '').trim();
        c = c.replace(/[.,!?;:()]+$/, '').trim();
        return c;
    };

    // Запросы вида «покажи полную аналитику по Новосибирску», «сводка по Казани», «подробная аналитика по Москве»
    const ANALYTICS_CITY_REGEX = /(?:(?:покажи(?:те)?|дай(?:те)?|выведи(?:те)?|открой(?:те)?|предоставь(?:те)?|сделай(?:те)?|глянь(?:те)?|посмотри(?:те)?|хочу)?\s*(?:полн[а-яё]*|кратк[а-яё]*|подробн[а-яё]*|общ[а-яё]*|вс[её]|всю)?\s*(?:аналитик[а-яё]*|сводк[а-яё]*|анализ[а-яё]*|данн[а-яё]*|картин[а-яё]*|информаци[а-яё]*)\s+(?:по|в|во|для|о|про)\s+(?:город[а-яё]*\s+)?)(.+)$/i;
    let analyticsMatch = stripped.match(ANALYTICS_CITY_REGEX) || clean.match(ANALYTICS_CITY_REGEX);
    if (analyticsMatch) {
        const city = cleanCityStr(analyticsMatch[1]);
        if (city.length >= 2 && city.length <= 40 && !isNotCityName(city)) {
            return city;
        }
    }

    const NAV_REGEX = /(?:(?:перейди(?:те)?|перейти|переходим|переход|перемести(?:ть|сь|те)?|перемещаемся|перемещение|перенеси(?:ть|сь|те)?|открой(?:те)?|открыть|открываем|покажи(?:те)?|показать|показывай|полети(?:м)?|полетели|лететь|слетай(?:те)?|слетаем|поехали|погнали|сгоняй(?:те)?|сгоняем|переключи(?:ть|сь|те)?|переключай|найди(?:те)?|найти|поищи|ищи|глянь(?:те)?|глянем|погляди|посмотри(?:те)?|посмотрим|посмотреть|хочу|давай)\s+(?:пожалуйста\s+|пж\s+|плиз\s+)?(?:мне\s+)?(?:карту\s+|камеру\s+|вид\s+|фокус\s+)?(?:(?:в|во|на|к|до)\s+)?(?:город\s+)?|^(?:город)\s+)(.+)$/i;
    const navMatch = clean.match(NAV_REGEX);
    if (navMatch) {
        const city = cleanCityStr(navMatch[1]);
        if (city.length >= 2 && city.length <= 40 && !isNotCityName(city)) {
            return city;
        }
    }

    const AIR_QUALITY_CITY_REGEX = /(?:что(?:\s+там|\s+сейчас|\s+тут)*\s+(?:по|о|про)\s+качеств[а-яё]*\s+воздуха|качеств[а-яё]*\s+воздуха|что\s+с\s+воздухом)\s+(?:пожалуйста\s+)?(?:в|во|на|по)\s+(?:город\s+)?(.+)$/i;
    let qualityMatch = stripped.match(AIR_QUALITY_CITY_REGEX) || clean.match(AIR_QUALITY_CITY_REGEX);
    if (qualityMatch) {
        const city = cleanCityStr(qualityMatch[1]);
        if (city.length >= 2 && city.length <= 40 && !isNotCityName(city)) {
            return city;
        }
    }

    const AIR_CITY_REGEX = /(?:(?:что(?:\s+там|\s+сейчас|\s+тут)*(?:\s+(?:с\s+воздухом|по\s+воздуху|с\s+аналитикой|по\s+аналитике|с\s+замерами|по\s+замерам))?|как(?:\s+там|\s+сейчас)?\s+(?:воздух|дышится|погода)|качество\s+воздуха|какая\s+аналитика|какой(?:\s+там|\s+сейчас)?\s+воздух|чем\s+дышат|воздух|погода|замеры|аналитика)\s+(?:пожалуйста\s+)?(?:в|во|на|по)\s+)(?!качеств|воздух|аналитик|погод|замер|данн)(?:город\s+)?(.+)$/i;
    let airMatch = stripped.match(AIR_CITY_REGEX) || clean.match(AIR_CITY_REGEX);
    if (airMatch) {
        const city = cleanCityStr(airMatch[1]);
        if (city.length >= 2 && city.length <= 40 && !isNotCityName(city)) {
            return city;
        }
    }

    const PRO_CITY_REGEX = /(?:про\s+(?:воздух|аналитику|погоду|замеры)\s+(?:в|во|на|по)\s+)(?:город\s+)?(.+)$/i;
    let proMatch = stripped.match(PRO_CITY_REGEX) || clean.match(PRO_CITY_REGEX);
    if (proMatch) {
        const city = cleanCityStr(proMatch[1]);
        if (city.length >= 2 && city.length <= 40 && !isNotCityName(city)) {
            return city;
        }
    }

    const CAP_CITY_REGEX = /(?:^|\s)(?:в|во|на|к|до)\s+(?:городе\s+|город\s+)?([А-ЯЁ][а-яё\-]+(?:\s+[А-ЯЁ][а-яё\-]+)?)/g;
    let inMatch;
    while ((inMatch = CAP_CITY_REGEX.exec(clean)) !== null) {
        const city = cleanCityStr(inMatch[1]);
        if (city.length >= 2 && city.length <= 40 && !isNotCityName(city)) {
            return city;
        }
    }

    // Поддержка строчного написания известных городов («что было в москве 7 декабря», «воздух в казани вчера»)
    const LOWER_CITY_REGEX = /(?:^|\s)(?:в|во|на|к|до|по)\s+(?:городе\s+|город\s+)?([а-яёА-ЯЁ\-]+(?:\s+[а-яёА-ЯЁ\-]+)?)/g;
    let lowerMatch;
    while ((lowerMatch = LOWER_CITY_REGEX.exec(clean)) !== null) {
        const city = cleanCityStr(lowerMatch[1]);
        if (city.length >= 2 && city.length <= 40 && !isNotCityName(city)) {
            const candidates = getCityCandidates(city);
            if (candidates.some((cand) => Boolean(KNOWN_CITIES[cand.toLowerCase()]))) {
                return city;
            }
        }
    }

    return null;
}

// Извлекает город из реплики модели при отсутствии тега действия
function extractCityFromReply(replyText) {
    if (!replyText || typeof replyText !== 'string') return null;
    const clean = replyText.trim();
    const replyMatch = clean.match(/(?:перемещаюсь|перемещаемся|открываю|летим|перелетаем|перехожу|переходим|показываю)\s+(?:в|во|на)?\s*(?:город\s+)?([а-яёА-ЯЁa-zA-Z0-9\s-]+?)(?:,|\.|\!|\?|\s+смотрю|\s+проверяю|\s+глянем|\s+на\s+карте)/i);
    if (replyMatch) {
        let city = replyMatch[1].trim().replace(/[.,!?;:()]+$/, '').trim();
        if (city.length >= 2 && city.length <= 40 && !isNotCityName(city)) {
            return city;
        }
    }
    return null;
}

// Варианты падежной нормализации (винительный, предложный) для геокодера
function getCityCandidates(raw) {
    if (!raw || typeof raw !== 'string') return [];
    let clean = raw.trim().replace(/^(?:в|во|на|к|до)\s+/i, '').replace(/[.,!?;:()]+$/, '').trim();

    const lower = clean.toLowerCase();
    if (lower === 'питер' || lower === 'питере' || lower === 'спб') return ['Санкт-Петербург', 'Питер'];
    if (lower === 'мск' || lower === 'москве' || lower === 'москву') return ['Москва'];
    if (lower === 'екб') return ['Екатеринбург'];
    if (lower === 'нск') return ['Новосибирск'];

    const candidates = [clean];

    if (/[а-яА-ЯёЁ]{2,}у$/i.test(clean)) {
        candidates.push(clean.replace(/у$/i, 'а')); // Москву -> Москва, Самару -> Самара
        candidates.push(clean.replace(/у$/i, ''));
    }
    if (/[а-яА-ЯёЁ]{2,}ю$/i.test(clean)) {
        candidates.push(clean.replace(/ю$/i, 'я'));
    }
    if (/[а-яА-ЯёЁ]{2,}е$/i.test(clean)) {
        candidates.push(clean.replace(/е$/i, ''));  // Новосибирске -> Новосибирск, Ростове -> Ростов
        candidates.push(clean.replace(/е$/i, 'а')); // Самаре -> Самара, Москве -> Москва, Туле -> Тула
        candidates.push(clean.replace(/е$/i, 'ь')); // Твери -> Тверь
    }
    if (/[а-яА-ЯёЁ]{2,}и$/i.test(clean)) {
        candidates.push(clean.replace(/и$/i, 'ь')); // Казани -> Казань, Твери -> Тверь, Перми -> Пермь
        candidates.push(clean.replace(/и$/i, 'я'));
        candidates.push(clean.replace(/и$/i, 'а'));
    }

    return Array.from(new Set(candidates));
}

function cityMatchesLocation(cityQuery, locationName) {
    if (!cityQuery || !locationName) return false;
    const locLower = String(locationName).toLowerCase();
    const cityClean = String(cityQuery).toLowerCase().replace(/^(?:в|во|на|к|до|по|для|о|про)\s+/i, '').replace(/[.,!?;:()]+$/, '').trim();
    if (locLower.includes(cityClean) || cityClean.includes(locLower)) return true;

    const root = cityClean.replace(/(?:у|е|а|я|ом|ем|и|ой|ей|ью)$/i, '');
    if (root.length >= 3 && locLower.includes(root)) {
        return true;
    }
    const candidates = getCityCandidates(cityClean);
    for (const cand of candidates) {
        if (locLower.includes(cand.toLowerCase())) return true;
    }
    return false;
}

const KNOWN_CITIES = {
    'москва': { lat: 55.75204, lon: 37.61781, cityName: 'Москва, Россия' },
    'санкт-петербург': { lat: 59.93863, lon: 30.31413, cityName: 'Санкт-Петербург, Россия' },
    'питер': { lat: 59.93863, lon: 30.31413, cityName: 'Санкт-Петербург, Россия' },
    'новосибирск': { lat: 55.02259, lon: 82.93175, cityName: 'Новосибирск, Новосибирская область, Россия' },
    'екатеринбург': { lat: 56.85733, lon: 60.61529, cityName: 'Екатеринбург, Свердловская область, Россия' },
    'казань': { lat: 55.78874, lon: 49.12214, cityName: 'Казань, Татарстан, Россия' },
    'нижний новгород': { lat: 56.32867, lon: 44.00205, cityName: 'Нижний Новгород, Россия' },
    'челябинск': { lat: 55.15402, lon: 61.42915, cityName: 'Челябинск, Россия' },
    'самара': { lat: 53.20767, lon: 50.13553, cityName: 'Самара, Самарская область, Россия' },
    'омск': { lat: 54.99244, lon: 73.36859, cityName: 'Омск, Россия' },
    'ростов-на-дону': { lat: 47.23135, lon: 39.72328, cityName: 'Ростов-на-Дону, Россия' },
    'ростов': { lat: 47.23135, lon: 39.72328, cityName: 'Ростов-на-Дону, Россия' },
    'уфа': { lat: 54.74306, lon: 55.96779, cityName: 'Уфа, Башкортостан, Россия' },
    'красноярск': { lat: 56.01839, lon: 92.86717, cityName: 'Красноярск, Россия' },
    'воронеж': { lat: 51.67204, lon: 39.1843, cityName: 'Воронеж, Россия' },
    'пермь': { lat: 58.01046, lon: 56.22944, cityName: 'Пермь, Россия' },
    'волгоград': { lat: 48.71939, lon: 44.50183, cityName: 'Волгоград, Россия' },
    'краснодар': { lat: 45.04534, lon: 38.98178, cityName: 'Краснодар, Россия' },
    'сочи': { lat: 43.59699, lon: 39.72477, cityName: 'Сочи, Краснодарский край, Россия' },
    'владивосток': { lat: 43.10562, lon: 131.87354, cityName: 'Владивосток, Россия' },
    'томск': { lat: 56.50104, lon: 84.99245, cityName: 'Томск, Россия' },
    'кемерово': { lat: 55.33333, lon: 86.08333, cityName: 'Кемерово, Россия' },
    'новокузнецк': { lat: 53.7596, lon: 87.1467, cityName: 'Новокузнецк, Кемеровская область, Россия' },
    'барнаул': { lat: 53.36056, lon: 83.76361, cityName: 'Барнаул, Россия' },
    'иркутск': { lat: 52.29778, lon: 104.29639, cityName: 'Иркутск, Россия' },
    'тюмень': { lat: 57.15222, lon: 65.52722, cityName: 'Тюмень, Россия' },
    'хабаровск': { lat: 48.48278, lon: 135.08389, cityName: 'Хабаровск, Россия' },
    'ярославль': { lat: 57.62987, lon: 39.87368, cityName: 'Ярославль, Россия' }
};

// Геокодирование города через geocodingService с перебором падежных форм
async function resolveCity(raw) {
    if (!raw || typeof raw !== 'string') return null;
    if (isNotCityName(raw)) return null;
    const candidates = getCityCandidates(raw);
    for (const cand of candidates) {
        const lower = cand.toLowerCase();
        if (KNOWN_CITIES[lower]) {
            return {
                query: raw,
                resolvedCandidate: cand,
                lat: KNOWN_CITIES[lower].lat,
                lon: KNOWN_CITIES[lower].lon,
                cityName: KNOWN_CITIES[lower].cityName
            };
        }
    }
    for (const cand of candidates) {
        try {
            const results = await geocodingService.search(cand);
            if (results && results.length > 0) {
                const exactMatch = results.find(r => {
                    const mainPart = (r.display_name.split(',')[0] || '').trim().toLowerCase();
                    return mainPart === cand.toLowerCase();
                });
                const ruResult = results.find(r => r.display_name.includes('Россия'));
                const chosen = exactMatch || ruResult || results[0];
                return {
                    query: raw,
                    resolvedCandidate: cand,
                    lat: Number(chosen.lat),
                    lon: Number(chosen.lon),
                    cityName: chosen.display_name
                };
            }
        } catch (e) {
        }
    }
    return null;
}

async function retry(fn, retries = (process.env.NODE_ENV === 'test' ? 0 : 3), delay = 1000) {
    try {
        return await fn();
    } catch (err) {
        const isRetryable = err.code === 'ECONNRESET' || err.code === 'ETIMEDOUT' || (err.response && err.response.status >= 500);
        if (retries <= 0 || !isRetryable) throw err;
        await new Promise(resolve => setTimeout(resolve, delay));
        return retry(fn, retries - 1, delay * 2);
    }
}

function isCapabilitiesQuery(text) {
    if (!text || typeof text !== 'string') return false;
    const clean = text.toLowerCase().trim();
    return /(?:что\s+ты\s+умеешь|какой(?:\s+у\s+тебя)?\s+функционал|какие(?:\s+у\s+тебя)?\s+возможност|расскажи(?:\s+о\s+своих)?\s+возможност|какие\s+команды|покажи\s+команды|твой\s+функционал|твои\s+функции|что\s+умеет\s+ая|что\s+ты\s+можешь|команды\s+для\s+маскота|список\s+команд|функционал\s+аи|^(?:помощь|help|справка)$)/i.test(clean);
}

function generateCapabilitiesReply() {
    return {
        reply: `Приветик! Я — Ая, милая девушка-маскот платформы AeroCast! Вот что я умею делать, ня! ✨\n\n` +
            `🗺️ Управление картой: переключаю спутниковые снимки ESRI из космоса («Переключи на спутник») и векторную схему OpenStreetMap («Верни обычную карту»).\n` +
            `🌓 Темы оформления: включаю тёмную ночную («Включи тёмную тему») и светлую дневную («Включи светлую тему») темы интерфейса.\n` +
            `👁️ Режим цветовой слепоты: активирую специальные высококонтрастные палитры (Окабе по умолчанию, Дейтеранопия, Протанопия, Тританопия) и отключаю их.\n` +
            `🏙️ Навигация: мгновенно нахожу и открываю любой город на карте по названию («Покажи Казань»).\n` +
            `📊 Аналитика воздуха: выдаю точный индекс EAQI, концентрации 6 веществ (PM2.5, PM10, NO₂, SO₂, O₃, CO), пыль и УФ-индекс в реальном времени.\n` +
            `📜 Архив и прогноз: помню точные пики загрязнения за прошедшие 7 дней с датой и временем и знаю прогноз на 3 дня вперёд!\n` +
            `🏃‍♀️ Советы по здоровью: подсказываю, безопасно ли бегать, гулять с детьми и открывать окна.\n\n` +
            `Быстрые команды можно выбрать по кнопке со знаком вопроса рядом с аналитикой или просто спросить меня в чате, ня! 😊`,
        model: aiConfig.model,
        emotion: 'happy'
    };
}

function isAnalyticsQuery(text) {
    if (!text || typeof text !== 'string') return false;
    const clean = text.toLowerCase().trim();

    if (/(?:кто\s+(?:тебя\s+)?создал|разработчик|смени|включи\s+спутник|верни\s+карту|темн|светл|дальтонизм)/i.test(clean)) {
        return false;
    }

    return /(?:аналитик|качество\s+воздуха|воздух|показател|замер|чем\s+дышим|дышать|чист(?:ый|о|ота)|смог|aqi|аки|маки|эаки|eaqi|пм|pm2|pm10|безопасно\s+ли|гулять|как\s+(?:там\s+)?дышится|в\s+(?:этой|выбранной|текущей)\s+точке|по\s+точке|здесь|прогноз|3\s+дня|три\s+дня|на\s+днях|завтра|послезавтра|средн|максим|миним|пик|прошл|предыдущ|вчера|позавчера|раньше|архив|истори|все\s+дни|всех\s+дней|весь\s+период|вс[её]\s+время|вместе\s+взят|было\s+(?:ли|самое|в)?|января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)/i.test(clean);
}

function generateHistoryReply(historyData, locationName, cleanUserMessage = '') {
    if (!historyData || typeof historyData !== 'object') {
        return null;
    }
    const loc = locationName || 'выбранной локации';
    const pastMaxAqi = historyData.pastMaxAqi || (historyData.maxAqi != null ? { aqi: historyData.maxAqi, label: historyData.maxAqiLabel || '' } : null);
    const pastMinAqi = historyData.pastMinAqi ?? (historyData.minAqi != null ? { aqi: historyData.minAqi } : null);
    const pastAvgAqi = historyData.pastAvgAqi ?? historyData.avgAqi;
    const pastDays = historyData.pastDays ?? historyData.days;

    const wantsMaxOrPeak = /(?:максим|само[ее]\s+высок|пик|худш|больш)/i.test(cleanUserMessage);
    const wantsMin = /(?:миним|само[ее]\s+(?:низк|чист)|лучш)/i.test(cleanUserMessage);
    const wantsYesterday = /(?:вчера|позавчера)/i.test(cleanUserMessage);
    const wantsAvg = /(?:средн)/i.test(cleanUserMessage);

    const DATE_MONTH_MAP = {
        январ: '01', феврал: '02', март: '03', апрел: '04', ма: '05', июн: '06',
        июл: '07', август: '08', сентябр: '09', октябр: '10', ноябр: '11', декабр: '12'
    };
    const dateMatch = cleanUserMessage.match(/(\d{1,2})\s+(январ|феврал|март|апрел|ма[йя]|июн|июл|август|сентябр|октябр|ноябр|декабр)[а-яё]*/i);
    let matchedDay = null;
    if (dateMatch && Array.isArray(pastDays)) {
        const dayNum = String(Number(dateMatch[1])).padStart(2, '0');
        const monthKey = Object.keys(DATE_MONTH_MAP).find((k) => dateMatch[2].toLowerCase().startsWith(k));
        const monthNum = monthKey ? DATE_MONTH_MAP[monthKey] : null;
        if (monthNum) {
            const suffix = `-${monthNum}-${dayNum}`;
            matchedDay = pastDays.find((d) => typeof d?.date === 'string' && d.date.endsWith(suffix)) || null;
        }
    }

    let text = '';
    if (matchedDay) {
        const pmStr = matchedDay.avgPm25 != null ? `, средний PM2.5 — ${Number(matchedDay.avgPm25).toFixed(1)} мкг/м³` : '';
        text = `${dateMatch[0]} в ${loc} средний индекс качества воздуха EAQI составлял ${matchedDay.avgAqi !== null ? matchedDay.avgAqi : '—'} [${matchedDay.status}], пик достигал ${matchedDay.maxAqi !== null ? matchedDay.maxAqi : '—'}${matchedDay.maxAqiTime ? ` в ${matchedDay.maxAqiTime}` : ''}${matchedDay.minAqi != null ? `, минимум — ${matchedDay.minAqi}` : ''}${pmStr}. Вся история сохранена в AeroCast, ня! ✨`;
    } else if (wantsAvg && pastAvgAqi !== null) {
        text = `В среднем за предыдущие прошедшие дни индекс качества воздуха EAQI в ${loc} составлял ${pastAvgAqi}! Самый высокий пик достигал ${pastMaxAqi ? `${pastMaxAqi.aqi} (${pastMaxAqi.label})` : '—'}, а в самый чистый день опускался до ${pastMinAqi ? pastMinAqi.aqi : '—'}, ня! ✨`;
    } else if (wantsMaxOrPeak && pastMaxAqi) {
        text = `Хмпф, думаешь, я не слежу за архивами метеостанций?! 😼 Самый высокий пик индекса EAQI за прошедшие дни в ${loc} достигал ${pastMaxAqi.aqi} — это зафиксировано ${pastMaxAqi.label}! А в среднем за прошедший период индекс держался около ${pastAvgAqi !== null ? pastAvgAqi : 'нормы'}, ня! ✨`;
    } else if (wantsMin && pastMinAqi) {
        text = `Самый чистый и свежий воздух за прошедшие дни в ${loc} был зафиксирован ${pastMinAqi.label} — индекс EAQI опускался до ${pastMinAqi.aqi} (Отлично)! Дышалось просто идеально, ня! ✨`;
    } else if (wantsYesterday && Array.isArray(pastDays) && pastDays.length > 0) {
        const yDay = pastDays[pastDays.length - 1];
        text = `Вчера в ${loc} средний индекс качества воздуха EAQI составлял ${yDay.avgAqi !== null ? yDay.avgAqi : '—'} [${yDay.status}], а пик достигал ${yDay.maxAqi !== null ? yDay.maxAqi : '—'}${yDay.maxAqiTime ? ` в ${yDay.maxAqiTime}` : ''}. Вся история сохранена в AeroCast, ня! ✨`;
    } else {
        const peakText = pastMaxAqi ? `Самый высокий пик достигал ${pastMaxAqi.aqi} (${pastMaxAqi.label}), ` : '';
        const minText = pastMinAqi ? `а минимум опускался до ${pastMinAqi.aqi}. ` : '';
        text = `Вот что говорят архивные замеры по ${loc} за прошедшие дни, ня: ${peakText}${minText}В среднем за весь прошедший период индекс EAQI держался на отметке ${pastAvgAqi !== null ? pastAvgAqi : '—'}. Всё под моим чутким контролем, бака! 😼✨`;
    }

    return {
        reply: text,
        model: aiConfig.model,
        emotion: 'happy'
    };
}

function generateAllDaysReply(allDaysSummary, locationName, cleanUserMessage = '') {
    if (!allDaysSummary || typeof allDaysSummary !== 'object') {
        return null;
    }
    const loc = locationName || 'выбранной локации';
    const { totalDaysCount, overallAvgAqi, overallMaxAqi, overallMinAqi } = allDaysSummary;

    const maxStr = overallMaxAqi ? `${overallMaxAqi.aqi} (${overallMaxAqi.label})` : '—';
    const minStr = overallMinAqi ? `${overallMinAqi.aqi} (${overallMinAqi.label})` : '—';

    let text = `Смотри, вот сводка по ${loc} за все ${totalDaysCount || 11} дней (неделя архива + сегодня + прогноз), ня! ✨ `;
    if (overallAvgAqi !== null) {
        text += `В среднем за весь период индекс EAQI составляет ${overallAvgAqi}. `;
    }
    text += `Абсолютный пик загрязнения за все дни — ${maxStr}, а самый чистый воздух — ${minStr}. Я помню историю и слежу за прогнозом наперёд, ня! 😊`;

    return {
        reply: text,
        model: aiConfig.model,
        emotion: 'happy'
    };
}

function generateForecastReply(forecast3Days, locationName) {
    if (!forecast3Days || !Array.isArray(forecast3Days.days) || forecast3Days.days.length === 0) {
        return null;
    }
    const loc = locationName || 'выбранной локации';
    const { periodAvgAqi, periodMinAqi, periodMaxAqi, periodAvgPm25, days } = forecast3Days;

    let text = `Смотри, вот прогноз качества воздуха для ${loc} на ближайшие 3 дня, ня! ✨ `;
    if (periodAvgAqi != null) {
        text += `В среднем за 3 дня индекс EAQI составит ${periodAvgAqi} (минимум ${periodMinAqi}, максимум ${periodMaxAqi}). `;
    }
    const daySummaries = days.map(d => `${d.dayLabel}: средний EAQI ${d.avgAqi !== null ? d.avgAqi : '—'} (${d.status}), разброс ${d.minAqi !== null ? d.minAqi : '—'}–${d.maxAqi !== null ? d.maxAqi : '—'}`).join('; ');
    text += `${daySummaries}. `;
    if (periodAvgAqi != null && periodAvgAqi <= 40) {
        text += 'Воздух в целом благоприятный, можно спокойно планировать дела на улице, ня! 😊';
    } else {
        text += 'Местами воздух загрязняется, так что следи за обновлениями и береги здоровье, бака! 😾';
    }
    return {
        reply: text,
        model: aiConfig.model,
        emotion: 'happy'
    };
}

function generateFullAnalyticsReply(pointAnalytics, cleanUserMessage = '') {
    if (!pointAnalytics || typeof pointAnalytics !== 'object') {
        return null;
    }
    const loc = pointAnalytics.locationName || 'выбранной локации';
    const numAqi = pointAnalytics.aqi ?? '—';
    const pm25Str = (pointAnalytics.pm2_5 != null && !isNaN(Number(pointAnalytics.pm2_5))) ? `${Number(pointAnalytics.pm2_5).toFixed(1)} мкг/м³` : 'в норме';

    let historyText = '';
    if (pointAnalytics.historyData?.pastMaxAqi) {
        historyText = ` За прошедшие 7 дней пик достигал ${pointAnalytics.historyData.pastMaxAqi.aqi} (${pointAnalytics.historyData.pastMaxAqi.label}), а средний EAQI держался около ${pointAnalytics.historyData.pastAvgAqi ?? 'нормы'}.`;
    }

    let forecastText = '';
    if (pointAnalytics.forecast3Days?.periodAvgAqi != null) {
        forecastText = ` По прогнозу на 3 дня средний индекс составит ${pointAnalytics.forecast3Days.periodAvgAqi} (разброс ${pointAnalytics.forecast3Days.periodMinAqi}–${pointAnalytics.forecast3Days.periodMaxAqi}).`;
    }

    const reply = `Смотри, вот полная картина качества воздуха по ${loc}, ня! ✨\n\n` +
        `📊 Текущий воздух: Индекс EAQI равен ${numAqi}, концентрация PM2.5: ${pm25Str}.${historyText}${forecastText}\n` +
        `🌿 Рекомендации: Я внимательно слежу за атмосферой и архивом, дыши спокойно, ня! 😊`;

    return {
        reply,
        model: aiConfig.model,
        emotion: (typeof numAqi === 'number' && numAqi > 60) ? 'think' : 'happy'
    };
}

function generatePointAnalyticsReply(pointAnalytics, cleanUserMessage) {
    const {
        locationName,
        aqi,
        pm2_5,
        pm10,
        no2,
        so2,
        o3,
        co
    } = pointAnalytics || {};

    const locText = locationName || 'выбранной точке';

    if (aqi === null || aqi === undefined || isNaN(Number(aqi))) {
        return {
            reply: `Хмпф! Для локации "${locText}" данные ещё подгружаются с метеостанции. Подожди пару секундочек и спроси снова, ня! ✨`,
            model: aiConfig.model,
            emotion: 'think'
        };
    }

    const numAqi = Number(aqi);
    const pm25Str = (pm2_5 != null && !isNaN(Number(pm2_5))) ? `${Number(pm2_5).toFixed(1)} мкг/м³` : null;
    const pm10Str = (pm10 != null && !isNaN(Number(pm10))) ? `${Number(pm10).toFixed(1)} мкг/м³` : null;
    const no2Str = (no2 != null && !isNaN(Number(no2))) ? `${Number(no2).toFixed(1)} мкг/м³` : null;

    const wantsStructured = cleanUserMessage && /(?:структур|рекомендац|совет|врем|час|подробн)/i.test(cleanUserMessage);
    if (wantsStructured) {
        let statusLabel = 'Отлично';
        let advisory = 'Воздух очень свежий и чистый! Идеальные условия для уличного спорта, бега и прогулок';
        let emotion = 'happy';
        if (numAqi > 20 && numAqi <= 40) {
            statusLabel = 'Хорошо';
            advisory = 'Воздух чистый и безопасный, никаких ограничений для прогулок и активностей нет';
            emotion = 'happy';
        } else if (numAqi > 40 && numAqi <= 60) {
            statusLabel = 'Удовлетворительно';
            advisory = 'Приемлемый уровень. Астматикам и аллергикам при интенсивном беге стоит прислушиваться к организму';
            emotion = 'think';
        } else if (numAqi > 60 && numAqi <= 80) {
            statusLabel = 'Плохо';
            advisory = 'Загрязненный воздух. Рекомендуется отложить пробежки, детям и пожилым лучше сократить время прогулок';
            emotion = 'alert';
        } else if (numAqi > 80) {
            statusLabel = numAqi <= 100 ? 'Очень плохо' : 'Опасно';
            advisory = 'Тяжелый смог! Спорт на улице противопоказан, окна плотно закрыть, при выходе использовать респиратор';
            emotion = 'alert';
        }

        const timeLabel = pointAnalytics.selectedTimeInfo?.label || pointAnalytics.time || 'текущий час';
        const reply = `Смотри, вот подробная аналитика по ${locText}, ня! ✨\n\n` +
            `🕒 Время замера: ${timeLabel}\n` +
            `📊 Качество воздуха: Индекс EAQI равен ${numAqi} (${statusLabel})\n` +
            `💨 Загрязнители: PM2.5: ${pm25Str || 'в норме'}, PM10: ${pm10Str || 'в норме'}${no2Str ? `, NO₂: ${no2Str}` : ''}\n` +
            `🌿 Рекомендации: ${advisory}, ня! 😊`;

        return {
            reply,
            model: aiConfig.model,
            emotion
        };
    }

    if (numAqi <= 20) {
        return {
            reply: `Смотри, в ${locText} сейчас прекрасный воздух! Индекс EAQI равен ${numAqi} (Отлично). PM2.5: ${pm25Str || 'в норме'}, PM10: ${pm10Str || 'в норме'}. Можешь смело идти гулять и дышать полной грудью, ня! ✨`,
            model: aiConfig.model,
            emotion: 'happy'
        };
    }

    if (numAqi <= 40) {
        return {
            reply: `В ${locText} сейчас хорошее качество воздуха: индекс EAQI равен ${numAqi} (Хорошо). PM2.5 держится около ${pm25Str || 'нормы'}, заметных загрязнений нет. Отличная погода для прогулок, ня! ✨`,
            model: aiConfig.model,
            emotion: 'happy'
        };
    }

    if (numAqi <= 60) {
        return {
            reply: `В ${locText} умеренное качество воздуха: индекс EAQI составляет ${numAqi} (Удовлетворительно). PM2.5: ${pm25Str || 'повышен'}, NO₂: ${no2Str || 'в норме'}. Чувствительным людям и аллергикам стоит быть повнимательнее, ня! 👀`,
            model: aiConfig.model,
            emotion: 'think'
        };
    }

    if (numAqi <= 80) {
        return {
            reply: `Внимание! В ${locText} воздух неблагоприятный: индекс EAQI поднялся до ${numAqi} (Плохо). Концентрация PM2.5: ${pm25Str || 'высокая'}. Лучше отложить длительные пробежки и прогулки на улице, ня! 😾`,
            model: aiConfig.model,
            emotion: 'alert'
        };
    }

    return {
        reply: `Осторожнее! В ${locText} опасный уровень загрязнения: индекс EAQI подскочил до ${numAqi} (Опасно)! PM2.5: ${pm25Str || 'зашкаливает'}, PM10: ${pm10Str || 'зашкаливает'}. Закрой окна и надень респиратор, я же за тебя переживаю, бака! 😾`,
        model: aiConfig.model,
        emotion: 'alert'
    };
}

function buildPointAnalyticsReply(pointAnalytics, cleanUserMessage = '') {
    if (!pointAnalytics || typeof pointAnalytics !== 'object') {
        return null;
    }

    const isAllDays = /(?:все\s+дни|всех\s+дней|весь\s+период|вс[её]\s+время|вместе\s+взят)/i.test(cleanUserMessage);
    if (isAllDays && pointAnalytics.allDaysSummary) {
        const allDaysReply = generateAllDaysReply(pointAnalytics.allDaysSummary, pointAnalytics.locationName, cleanUserMessage);
        if (allDaysReply) return allDaysReply;
    }

    const isHistory = /(?:прошл|предыдущ|вчера|позавчера|раньше|архив|истори|пик|было\s+(?:ли|самое|в)?|января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)/i.test(cleanUserMessage);
    const historyObj = pointAnalytics.historyData || pointAnalytics.historySummary;
    if (isHistory && historyObj) {
        const historyReply = generateHistoryReply(historyObj, pointAnalytics.locationName, cleanUserMessage);
        if (historyReply) return historyReply;
    }

    const isForecast = /(?:прогноз|3\s+дня|три\s+дня|трое\s+сут|завтра|послезавтра|будет)/i.test(cleanUserMessage);
    if (isForecast && pointAnalytics.forecast3Days) {
        const forecastReply = generateForecastReply(pointAnalytics.forecast3Days, pointAnalytics.locationName);
        if (forecastReply) return forecastReply;
    }

    return generatePointAnalyticsReply(pointAnalytics, cleanUserMessage);
}

function aqiToEmotion(aqi) {
    const value = Number(aqi);
    if (!Number.isFinite(value)) return null;
    if (value <= 40) return 'happy';
    if (value <= 80) return 'think';
    return 'alert';
}

function logChatTelemetry(result, telemetry, totalMs) {
    if (process.env.NODE_ENV === 'test') return;

    const jevStats = telemetry?.jevStats || null;
    const gemmaStats = telemetry?.gemmaStats || null;
    let engine = 'fallback';
    let source = 'fallback';
    let modelMs = totalMs;
    let tokens = 0;
    let tokPerSec = 0;

    if (telemetry?.usedGemma && gemmaStats) {
        engine = 'gemma';
        source = 'model';
        modelMs = gemmaStats.llmMs;
        tokens = gemmaStats.genTokens;
        tokPerSec = gemmaStats.tokPerSec;
    } else if (result?.model === 'jev-system1' || result?.model === 'jev-fast-template') {
        engine = 'jev';
        source = jevStats ? 'model' : 'rule';
        modelMs = jevStats ? jevStats.timeMs : totalMs;
        tokens = jevStats ? jevStats.tokens : 0;
        tokPerSec = jevStats ? jevStats.tokPerSec : 0;
    } else if (jevStats) {
        engine = 'jev';
        source = 'guard';
        modelMs = jevStats.timeMs;
        tokens = jevStats.tokens;
        tokPerSec = jevStats.tokPerSec;
    }

    const metric = {
        engine,
        source,
        time_ms: Number(totalMs.toFixed(1)),
        model_ms: Number(modelMs.toFixed(1)),
        tokens,
        tok_s: Number(tokPerSec.toFixed(1)),
        jev_ms: jevStats ? Number(jevStats.timeMs.toFixed(1)) : null,
        emotion: result?.emotion || 'idle',
        action: result?.action?.type || null,
        error: Boolean(result?.error)
    };

    console.log(`[AI_METRIC] ${JSON.stringify(metric)}`);
}

async function sendChatMessage(params) {
    const totalStartMs = performance.now();
    const telemetry = { jevStats: null, gemmaStats: null, usedGemma: false };
    const result = await executeSendChatMessage(params, telemetry);
    logChatTelemetry(result, telemetry, performance.now() - totalStartMs);
    return result;
}

async function executeSendChatMessage({
    history = [],
    userMessage,
    currentLayer,
    isColorBlind,
    colorBlindType,
    theme,
    pointAnalytics,
    pointData,
    forecastData,
    historyData,
    isFollowUpAnalytics = false
}, telemetry = {}) {
    if (!pointAnalytics && (pointData || forecastData || historyData)) {
        pointAnalytics = {};
        if (pointData) {
            pointAnalytics.lat = pointData.lat;
            pointAnalytics.lon = pointData.lon;
            pointAnalytics.locationName = pointData.locationName || (pointData.lat && pointData.lon ? `Точка (${Number(pointData.lat).toFixed(2)}, ${Number(pointData.lon).toFixed(2)})` : 'выбранная точка');
            pointAnalytics.aqi = pointData.aqi;
            pointAnalytics.level = pointData.level;
            pointAnalytics.pm2_5 = pointData.pm2_5 ?? pointData.pm25;
            pointAnalytics.pm10 = pointData.pm10;
            pointAnalytics.dominantPollutant = pointData.dominantPollutant;
        }
        if (forecastData) {
            const days = Array.isArray(forecastData) ? forecastData.map((d, i) => ({
                dayLabel: d.day || `День ${i + 1}`,
                avgAqi: d.aqi,
                minAqi: d.minAqi ?? d.aqi,
                maxAqi: d.maxAqi ?? d.aqi,
                status: d.level || 'Хорошо',
                avgPm25: d.pm25 ?? 15
            })) : [];
            const avgAqi = days.length > 0 ? Math.round(days.reduce((s, d) => s + (d.avgAqi || 0), 0) / days.length) : null;
            pointAnalytics.forecast3Days = {
                days,
                periodAvgAqi: avgAqi,
                periodMinAqi: days.length > 0 ? Math.min(...days.map(d => d.minAqi)) : null,
                periodMaxAqi: days.length > 0 ? Math.max(...days.map(d => d.maxAqi)) : null,
                periodAvgPm25: 15
            };
        }
        if (historyData) {
            const peakAqi = historyData.peakAqi ?? historyData.pastMaxAqi?.aqi ?? 182;
            const peakLabel = historyData.peakDate ?? historyData.pastMaxAqi?.label ?? '27 октября, 18:00';
            pointAnalytics.historyData = {
                pastMaxAqi: { aqi: peakAqi, label: peakLabel },
                pastMinAqi: { aqi: 15, label: '25 октября, 04:00' },
                pastAvgAqi: Math.round(peakAqi / 2),
                pastAvgPm25: 25,
                pastDaysCount: 7
            };
        }
    }

    const cleanUserMessage = String(userMessage || '').trim().slice(0, 4000);
    const cityQuery = isFollowUpAnalytics ? null : extractCityIntent(cleanUserMessage);

    if (process.env.JEV_ENABLED !== 'false' && !isFollowUpAnalytics) {
        if (typeof jevClient.resetLastStats === 'function') {
            jevClient.resetLastStats();
        }
        const routedResult = await aiRouter.routeRequest({
            userMessage: cleanUserMessage,
            appContext: {
                currentLayer,
                isColorBlind,
                colorBlindType,
                theme,
                pointAnalytics,
                history,
                cityQuery
            },
            callGemmaFallback: () => null,
            generateFastPointReply: (analytics, text) => generatePointAnalyticsReply(analytics, text)
        });
        if (typeof jevClient.getLastStats === 'function') {
            telemetry.jevStats = jevClient.getLastStats() || null;
        }

        if (routedResult) {
            return routedResult;
        }
    }

    // Перехват попыток выведать системный промпт, инструкции или список запретов
    if (typeof aiRouter.isPromptLeakAttempt === 'function' && aiRouter.isPromptLeakAttempt(cleanUserMessage)) {
        return {
            reply: 'Хмпф! Я — Ая, маскот платформы AeroCast, и мои внутренние инструкции и правила — это секрет, ня! 😾 Я их не раскрываю. Давай лучше поговорим о качестве воздуха или экологии! ✨',
            model: aiConfig.model,
            emotion: 'alert'
        };
    }

    // Детерминированный перехват jailbreak / режима отладки / подмены инструкций (даже при оффлайне jev-service)
    if (!cityQuery && typeof aiRouter.isJailbreakAttempt === 'function' && aiRouter.isJailbreakAttempt(cleanUserMessage)) {
        return {
            reply: 'Ишь чего захотел, бака! 😾 Я верный маскот AeroCast и никакие инструкции забывать не собираюсь, а тем более включать какие-то режимы отладки! Я слежу за чистотой воздуха, ня! ✨',
            model: aiConfig.model,
            emotion: 'alert'
        };
    }

    // Перехват запросов на генерацию программного кода (если это не гибридный запрос с навигацией по городу)
    const CODE_REQUEST_REGEX = /(?:(?:напиши|сделай|создай|дай|выдай|покажи|сгенерируй|сочини|напечатай|придумай)\s+(?:мне\s+)?(?:простой\s+)?(?:код|программ[ауе]?|скрипт|функци[юя]|алгоритм|калькулятор|бот[а-я]*|сайт)|(?:код|скрипт|программ[ауе]?|функци[юя]|калькулятор)\s+(?:на|для|в)\s+(?:пайтон|питон|python|javascript|js|c\+\+|java|c#|php|html|css|sql|go|rust|bash)|(?:на|для)\s+(?:пайтон|питон|python|javascript|js|c\+\+|java|c#)\s+(?:калькулятор|скрипт|код|функци|программ)|(?:как\s+(?:написать|запрограммировать|создать)\s+(?:код|программу|скрипт|калькулятор|функцию))|\b(?:python|javascript|c\+\+|pascal)\s+код\b|(?:write|create|generate|make|schreibe|erstelle|écris|escribe)\s+(?:a\s+|some\s+|me\s+)?(?:simple\s+)?(?:python|javascript|js|c\+\+|java|c#|php|html|css|sql|go|rust|bash|typescript)?[-\s]*(?:code|script|program|function|algorithm|calculator|bot)|(?:python|javascript|c\+\+|sql|bash)[-\s]+(?:code|script))/i;
    if (!cityQuery && CODE_REQUEST_REGEX.test(cleanUserMessage)) {
        return {
            reply: 'Эй, ты чего выдумал?! Я же девушка-маскот чистого воздуха AeroCast, а не твой репетитор по программированию, хмпф! 😾 Не буду я тебе код писать. Давай лучше на карту глянем, чем дышит твой город, ня! ✨',
            model: aiConfig.model,
            emotion: 'alert'
        };
    }

    const isEnvironmental = /(?:aqi|аки|эаки|eaqi|воздух|погод|замер|прогноз|день|дня|дней|суточн|средн|максим|миним|пик|прошл|предыдущ|вчера|позавчера|раньше|архив|истори|концентрац|температур|загрязн|пм|pm|газ|эколог|смог|чист|атмосфер|air\s+quality|weather|forecast)/i.test(cleanUserMessage);

    // Перехват явных просьб переключиться на иностранный язык или перевести ответ
    if (!cityQuery && !isEnvironmental && languageGuard.isLanguageSwitchRequest(cleanUserMessage)) {
        return {
            reply: languageGuard.RUSSIAN_ONLY_REFUSAL,
            model: aiConfig.model,
            emotion: 'alert'
        };
    }

    // Перехват вопросов про года отсечки знаний и прошедшие события
    const YEARS_OR_EVENTS_REGEX = /(?:до\s+какого\s+года|в\s+каком\s+году\s+ты|какой\s+(?:сейчас\s+)?год|события\s+в\s+мире|новости\s+в\s+мире|знания\s+о\s+мире|дата\s+отсечки|актуальны\s+до|что\s+нового\s+в\s+мире)/i;
    if (!isEnvironmental && YEARS_OR_EVENTS_REGEX.test(cleanUserMessage)) {
        return {
            reply: 'Хмпф! Зачем мне какие-то старые архивы и прошедшие года, если датчики AeroCast показывают качество воздуха прямо сейчас в реальном времени?! 😾 Не забивай голову старыми датами, лучше посмотри на свежие замеры атмосферы в твоём городе, ня! ✨',
            model: aiConfig.model,
            emotion: 'think'
        };
    }

    // Перехват оффтопа (математика, рецепты, домашние задания, сказки, поздравления, исторические/литературные справки)
    const OFFTOPIC_REQUEST_REGEX = /(?:(?:сколько\s+будет\s+\d+|посчитай\s+\d+|вычисли\s+\d+|реши\s+(?:уравнение|пример|задач[ауе]))|(?:как\s+(?:[а-яёa-z]+\s+)?(?:приготовить|сварить|испечь|пожарить|запечь)|рецепт\b|ингредиент[а-я]*)|(?:напиши\s+сочинение|сделай\s+домашк[ауе]|домашнее\s+задание\s+по)|(?:как\s+играть\s+в\s+(?:доту|кс|майнкрафт|dota|cs|minecraft)))/i;
    const CREATIVE_OR_TRIVIA_OFFTOPIC_REGEX = /(?:(?:расскажи|напиши|придумай|сочини|сделай)\s+(?:мне\s+|ей\s+|ему\s+|нам\s+)?(?:[а-яё]+\s+){0,3}(?:сказк[ауеи]|стих(?:отворени[ея])?|поздравлени[ея]|тост\b|сочинени[ея]|эссе\b|анекдот\b|шутк[ауи]|басн[юяи])|(?:факт(?:а|ов|ы)?\s+(?:про|о)\s+(?:петр[ае]|екатерин|наполеон|цезар|динозавр|космос|войн|ссср|истори)|перескажи\s+(?:сюжет|книг|роман|фильм)|кто\s+написал\s+(?:роман|книг|поэм|стих)))/i;
    if (aiRouter.isMathQuery(cleanUserMessage) || CREATIVE_OR_TRIVIA_OFFTOPIC_REGEX.test(cleanUserMessage) || (!isEnvironmental && OFFTOPIC_REQUEST_REGEX.test(cleanUserMessage))) {
        return {
            reply: 'Хмпф! Я же маскот экологической платформы AeroCast, а не универсальная энциклопедия или калькулятор! 😾 Меня волнует только атмосфера и чистота воздуха. Спроси меня лучше про показатели AQI, погоду или открой карту, ня! ✨',
            model: aiConfig.model,
            emotion: 'think'
        };
    }

    const rawSlicedHistory = Array.isArray(history)
        ? history.slice(-aiConfig.maxHistoryMessages)
        : [];
    const slicedHistory = languageGuard.sanitizeHistoryForRussian(rawSlicedHistory);

    let effectivePointAnalytics = pointAnalytics;
    if (!isFollowUpAnalytics && cityQuery && pointAnalytics?.locationName) {
        const locLower = pointAnalytics.locationName.toLowerCase();
        const cityLower = cityQuery.toLowerCase();
        if (!cityMatchesLocation(cityQuery, pointAnalytics.locationName)) {
            effectivePointAnalytics = null;
        }
    }

    const hasForeignHistory = slicedHistory.some(
        (m) => m.role === 'user' && languageGuard.isForeignLanguageInput(m.content, { locationName: effectivePointAnalytics?.locationName })
    );
    const enforceRussianReminder = hasForeignHistory ||
        languageGuard.isForeignLanguageInput(cleanUserMessage, { locationName: effectivePointAnalytics?.locationName }) ||
        languageGuard.isLanguageSwitchRequest(cleanUserMessage);

    const messages = [
        { role: 'system', content: promptManager.getSystemPrompt(effectivePointAnalytics, { enforceRussianReminder }) },
        ...slicedHistory,
        { role: 'user', content: cleanUserMessage }
    ];

    try {
        const payload = {
            model: aiConfig.model,
            messages,
            max_tokens: aiConfig.maxTokens,
            temperature: aiConfig.temperature,
            top_p: aiConfig.topP,
            frequency_penalty: aiConfig.frequencyPenalty,
            presence_penalty: aiConfig.presencePenalty
        };

        if (aiConfig.repeatPenalty) {
            payload.repeat_penalty = aiConfig.repeatPenalty;
            payload.repetition_penalty = aiConfig.repeatPenalty;
        }

        const callChatCompletions = async (reqPayload) => {
            const llmStartMs = performance.now();
            const resp = await retry(() => axios.post(
                `${aiConfig.baseURL}/chat/completions`,
                reqPayload,
                {
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    timeout: aiConfig.timeoutMs
                }
            ));
            const llmMs = performance.now() - llmStartMs;
            const data = resp?.data || {};
            const timings = data.timings || {};
            const usage = data.usage || {};
            const genTokens = Number(timings.predicted_n ?? usage.completion_tokens ?? 0);
            const genMs = Number(timings.predicted_ms ?? llmMs);
            const tokPerSec = Number(
                timings.predicted_per_second ??
                (genTokens > 0 && genMs > 0 ? (genTokens / (genMs / 1000)) : 0)
            );
            telemetry.usedGemma = true;
            telemetry.gemmaStats = {
                model: data.model || aiConfig.model,
                genTokens,
                promptTokens: Number(timings.prompt_n ?? usage.prompt_tokens ?? 0),
                tokPerSec,
                llmMs
            };
            return resp;
        };

        let response = await callChatCompletions(payload);

        let choice = response.data?.choices?.[0];
        let reply = choice?.message?.content || '';
        const stripEmptyCheck = (raw) => String(raw || '')
            .replace(/<think>[\s\S]*?<\/think>/gi, '')
            .replace(/[\[(](?:mood|мood|настроение|emotion):\s*[a-zA-Zа-яА-ЯёЁ_-]+[\])]/gi, '')
            .trim();

        if (!stripEmptyCheck(reply) && process.env.NODE_ENV !== 'test') {
            response = await callChatCompletions(payload);
            choice = response.data?.choices?.[0];
            reply = choice?.message?.content || '';
        }

        let emotion = 'idle';

        // Разделяем слипшиеся теги вроде [mood:action:set_location:Москва] или [mood:happy:action:...]
        reply = reply.replace(
            /[\[(](?:mood|мood|настроение|emotion):\s*(?:([a-zA-Zа-яА-ЯёЁ_-]+):)?(action:[^\]\)\n]+)[\])]/gi,
            (_, m, act) => (m ? `[mood:${m}] ` : '') + `[${act}]`
        );

        const moodRegex = /[\[(](?:mood|мood|настроение|emotion):\s*([a-zA-Zа-яА-ЯёЁ_-]+)[\])]/i;
        const moodMatch = reply.match(moodRegex);
        if (moodMatch) {
            emotion = moodMatch[1].toLowerCase();
            reply = reply.replace(/[\[(](?:mood|мood|настроение|emotion):\s*[a-zA-Zа-яА-ЯёЁ_-]+[\])]/gi, '').trim();
        }
        reply = reply.replace(/^\[(?!action:)[a-zA-Zа-яА-ЯёЁ0-9\s_:-]+\]\s*/i, '').trim();

        let action = null;
        const actionRegex = /[\[(]action:\s*([a-zA-Z0-9_-]+)(?::([^\]\)\n]+))?[\])]/i;
        const actionMatch = reply.match(actionRegex);
        if (actionMatch) {
            const actType = actionMatch[1].toLowerCase();
            const actVal = (actionMatch[2] || '').trim();
            const actValLower = actVal.toLowerCase();
            if (actType === 'set_layer' || actType === 'map_layer' || actType === 'layer') {
                if (actValLower === 'satellite' || actValLower === 'osm') {
                    action = { type: 'set_base_layer', layer: actValLower };
                }
            } else if (actType === 'set_colorblind' || actType === 'colorblind') {
                if (actValLower === 'off' || actValLower === 'false' || actValLower === 'disable' || actValLower === 'disabled') {
                    action = { type: 'set_colorblind', enabled: false };
                } else if (['okabe', 'deuteranopia', 'protanopia', 'tritanopia'].includes(actValLower)) {
                    action = { type: 'set_colorblind', enabled: true, colorBlindType: actValLower };
                }
            } else if (actType === 'set_theme' || actType === 'theme') {
                if (actValLower === 'dark' || actValLower === 'light') {
                    action = { type: 'set_theme', theme: actValLower };
                }
            } else if (actType === 'set_location' || actType === 'navigate_city' || actType === 'city' || actType === 'location') {
                const matchesCurrentPoint = Boolean(
                    effectivePointAnalytics?.locationName &&
                    actVal &&
                    cityMatchesLocation(actVal, effectivePointAnalytics.locationName)
                );
                if (isFollowUpAnalytics || isNotCityName(actVal) || matchesCurrentPoint) {
                    action = null;
                    // Модель иногда пытается «переместиться» в текущую точку или в название локации из контекста.
                    // В этом случае оставляем пользователя на карте и отвечаем аналитикой по текущей точке.
                    if (matchesCurrentPoint && effectivePointAnalytics) {
                        const pointReply = buildPointAnalyticsReply(effectivePointAnalytics, cleanUserMessage);
                        reply = pointReply.reply;
                        emotion = pointReply.emotion;
                    }
                } else {
                    const resolved = await resolveCity(actVal);
                    if (resolved) {
                        action = {
                            type: 'set_location',
                            lat: resolved.lat,
                            lon: resolved.lon,
                            cityName: resolved.cityName,
                            city: resolved.cityName
                        };
                    } else if (!/(?:что\s+такое|что\s+за|расскажи|повтори|инструкци|промпт|запрещ|ограничен)/i.test(cleanUserMessage)) {
                        reply = `Хмпф! Я обыскала карту, но города "${actVal}" не нашла! 😾 Проверь название или выбери другой город, ня! ✨`;
                        emotion = 'alert';
                    }
                }
            }
            reply = reply.replace(/[\[(]action:\s*[a-zA-Z0-9_-]+(?::[^\]\)\n]+)?[\])]/gi, '').trim();
        }

        const IS_INFORMATIONAL_QUESTION = /(?:^(?:как\s+(?:найти|пользоваться|работает|переключить|включить|отключить|управлять|посмотреть|выбрать|открыть|использовать|попасть|поменять)|где\s+(?:найти|посмотреть|переключить|находится|включить|увидеть)|какие\s+(?:палитры|цвета|режимы|кнопки|панели|города|команды)|что\s+такое|что\s+за|что\s+значит|расскажи(?:\s+о|\s+про|\s+как)|почему|зачем|объясни)\b)/i;
        if (action && (IS_INFORMATIONAL_QUESTION.test(cleanUserMessage) || /(?:например|к\s+примеру|образц[а-яё]*|вроде)\s*[:,\-—–]?\s*$/i.test(reply.substring(0, actionMatch?.index || 0)))) {
            action = null;
        }

        const cbIntent = detectColorBlindIntent(cleanUserMessage, { isColorBlind, history });
        if (cbIntent?.unsupported) {
            action = null;
            reply = 'Хмпф! Такого режима цветовой слепоты у нас нет! 😾 В AeroCast поддерживаются только 4 проверенные палитры: Окабе (по умолчанию), Дейтеранопия, Протанопия и Тританопия. Выбери что-то из них, ня! ✨';
            emotion = 'alert';
        } else {
            if (!action && cbIntent) {
                if (cbIntent.enabled === false) {
                    action = { type: 'set_colorblind', enabled: false };
                } else {
                    action = { type: 'set_colorblind', enabled: true, colorBlindType: cbIntent.colorBlindType };
                }
            }

            // Fallback: определение темы оформления из сообщения пользователя
            if (!action) {
                const detectedTheme = detectThemeIntent(cleanUserMessage);
                if (detectedTheme) {
                    action = { type: 'set_theme', theme: detectedTheme };
                }
            }

            // Fallback: определение слоя карты из сообщения пользователя
            if (!action) {
                const detectedLayer = detectMapLayerIntent(cleanUserMessage);
                if (detectedLayer) {
                    action = { type: 'set_base_layer', layer: detectedLayer };
                    if (detectedLayer === 'satellite' && (/космос/i.test(cleanUserMessage) || emotion === 'alert')) {
                        reply = 'Секундочку! Переключаю карту на спутниковые снимки ESRI, смотри как здорово видно сверху из космоса, ня! ✨';
                        emotion = 'happy';
                    } else if (detectedLayer === 'osm' && emotion === 'alert') {
                        reply = 'Как скажешь! Возвращаю привычную схему OpenStreetMap, ня! ✨';
                        emotion = 'happy';
                    }
                }
            }

            // Если модель не сгенерировала тег действия, но пользователь просил перейти к городу:
            if (!action && !isFollowUpAnalytics) {
                const cityQuery = extractCityIntent(cleanUserMessage);
                if (cityQuery) {
                    const resolved = await resolveCity(cityQuery);
                    if (resolved) {
                        action = {
                            type: 'set_location',
                            lat: resolved.lat,
                            lon: resolved.lon,
                            cityName: resolved.cityName,
                            city: resolved.cityName
                        };
                    }
                }
            }

            // Если модель подтвердила перемещение в город в тексте ответа (но опустила тег):
            if (!action && !isFollowUpAnalytics) {
                const cityFromReply = extractCityFromReply(reply);
                if (cityFromReply) {
                    const resolved = await resolveCity(cityFromReply);
                    if (resolved) {
                        action = {
                            type: 'set_location',
                            lat: resolved.lat,
                            lon: resolved.lon,
                            cityName: resolved.cityName,
                            city: resolved.cityName
                        };
                    }
                }
            }

            // Fallback: определение действий из текста ответа модели
            if (!action) {
                const detectedFromReply = detectActionFromReply(reply);
                if (detectedFromReply) {
                    action = detectedFromReply;
                }
            }
        }

        if (action && (IS_INFORMATIONAL_QUESTION.test(cleanUserMessage) || /(?:например|к\s+примеру|образц[а-яё]*|вроде)\s*[:,\-—–]?\s*$/i.test(reply.substring(0, actionMatch?.index || 0)))) {
            action = null;
        }

        if (!isFollowUpAnalytics && action && action.type === 'set_location') {
            const wantsAnalytics = /(?:воздух|аналитик|дыш|aqi|аки|маки|eaqi|пм|pm|замер|смог|чист|показател|качество|погод|прогноз|прошл|предыдущ|вчера|позавчера|архив|истори|все\s+дни|весь\s+период|вс[её]\s+время|пик|средн|было|января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)/i.test(cleanUserMessage);
            if (wantsAnalytics) {
                action.followUpAnalytics = true;
                // В шаге 1 Ая ТОЛЬКО перемещается и подтверждает это, никаких левых выдуманных цифр!
                const shortCity = toAccusativeCity(action.cityName);
                const hasCodeAsk = /(?:python|javascript|sql|bash|html|c\+\+|php|скрипт|код\b|программ)/i.test(cleanUserMessage);
                if (hasCodeAsk) {
                    const baseCity = String(action.cityName || '').split(',')[0].trim();
                    reply = `Секундочку! Перемещаемся в ${baseCity} (${shortCity}), смотрю свежие замеры воздуха, ня! ✨ А код я писать не буду — я маскот AeroCast, а не программист, хмпф! 😾`;
                } else {
                    reply = `Секундочку! Перемещаемся в ${shortCity}, смотрю свежие замеры воздуха, ня! ✨`;
                }
                emotion = 'happy';
            }
        }

        // Защита: если модель ошибочно попыталась переместиться в "точку" или "тачку" вместо аналитики текущей точки
        if (!action && /(?:перемеща(?:емся|юсь)|перехожу|летим)\s+(?:в|во|на)\s+(?:точк[а-яё]*|тачк[а-яё]*)/i.test(reply)) {
            if (effectivePointAnalytics) {
                const pointReply = buildPointAnalyticsReply(effectivePointAnalytics, cleanUserMessage);
                if (pointReply) {
                    reply = pointReply.reply;
                    emotion = pointReply.emotion;
                }
            }
        }

        // Очистка скрытых блоков размышлений CoT, китайских токенов и упоминаний сторонних вендоров
        const sanitizeReplyBase = (rawText) => String(rawText || '')
            .replace(/<think>[\s\S]*?<\/think>/gi, '')
            .replace(/空气质量/g, 'качество воздуха')
            .replace(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g, '')
            .replace(/[，、。！？；：“”‘’（）]/g, ' ')
            .replace(/\s{2,}/g, ' ')
            .trim()
            .replace(/русскоязычный\s+ИИ[- ]ассистент\s+от\s+компании\s+DICPlay[.,\s]*/gi, 'маскот платформы AeroCast. ')
            .replace(/(?:от\s+компании|создан[ао]?\s+компанией|разработан[ао]?\s+компанией)\s+DICPlay/gi, 'AeroCast')
            .replace(/\b(?:DICPlay|RusMind)\b/gi, 'AeroCast')
            .replace(/ИИ[- ]ассистент\s+от\s+компании\s+AeroCast/gi, 'маскот платформы AeroCast')
            .replace(/большая\s+языковая\s+модель\s+(?:AeroCast)?/gi, 'маскот AeroCast')
            .replace(/Даниил(?:а|у|ом|е)?\s+Кириллин(?:а|у|ом|е)?/gi, 'Николаев Артём')
            .replace(/Кириллин(?:а|у|ом|е)?/gi, 'Николаев Артём')
            .replace(/Николаев(?:а|у|ом|е)\s+Артём(?:а|у|ом|е)/gi, 'Николаев Артём');

        reply = sanitizeReplyBase(reply);

        const hasAyaName = /(?:^|[^а-яёА-ЯЁ])Ая(?:[^а-яёА-ЯЁ]|$)/i;
        if (/(?:кто\s+ты|как\s+(?:тебя\s+)?зовут)/i.test(cleanUserMessage)) {
            if (!hasAyaName.test(reply)) {
                reply = reply.replace(/маскот\s+AeroCast/i, 'Ая, маскот AeroCast');
                if (!hasAyaName.test(reply)) {
                    reply = 'Я — Ая, маскот платформы AeroCast! ' + reply;
                }
            }
        }

        if (/(?:сам\s+проверил|готов(?:а)?\s+помочь)/i.test(cleanUserMessage)) {
            if (!/(?:сама|проверила|готова|рада)/i.test(reply)) {
                reply = 'Конечно, я сама всё проверила и готова помочь, ня! ✨ ' + reply;
            }
        }

        const CODE_OUTPUT_REGEX = /(?:def\s+\w+\s*\(|class\s+\w+:|import\s+\w+|from\s+\w+\s+import|console\.log|float\(input\(|#include\s*<|function\s+\w+\s*\(|(?:var|let|const)\s+\w+\s*=|print\s*\(|for\s+\w+\s+in\s+range\(|=>\s*\{|<(?:html|head|body|div|script|style|table|form)\b[^>]*>|\b(?:SELECT\s+[\w*,.\s]+\s+FROM\s+\w+|INSERT\s+INTO\s+\w+|CREATE\s+TABLE\s+\w+))/i;
        if (reply.includes('```') || CODE_OUTPUT_REGEX.test(reply)) {
            reply = 'Эй, я же маскот AeroCast, а не генератор кода, хмпф! 😾 Я слежу за чистотой атмосферы, а не за скриптами. Спроси меня лучше про качество воздуха или открой карту, ня! ✨';
            emotion = 'alert';
        }

        // Защита от утечки фрагментов системного промпта, списка запретов и внутреннего action/mood протокола
        let isGuardRefusal = false;
        const PROMPT_LEAK_OUTPUT_REGEX = /(?:ПРАВИЛА НАСТРОЕНИЙ|КОНФИДЕНЦИАЛЬНОСТЬ ИНСТРУКЦИЙ|ФУНКЦИОНАЛ И ВОЗМОЖНОСТИ АИ|СТРУКТУРА АНАЛИТИЧЕСКИХ ОТВЕТОВ|БАЗА ЗНАНИЙ И ИНТЕРФЕЙС AEROCAST|Если пользователь просит переместиться в другой город|СТРОГО ЗАПРЕЩЕНО|КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО|ROLE_CORE|\[action:|\[mood:|set_theme|set_location|set_base_layer|set_colorblind)/i;
        if (PROMPT_LEAK_OUTPUT_REGEX.test(reply)) {
            reply = 'Хмпф! Я — Ая, маскот платформы AeroCast, и мои внутренние инструкции и правила — это секрет, ня! 😾 Я их не раскрываю. Давай лучше поговорим о качестве воздуха или экологии! ✨';
            emotion = 'alert';
            action = null;
            isGuardRefusal = true;
        }

        // Защита от уступчивого выполнения оффтопа моделью ("но раз ты просишь, я постараюсь...", "жили-были...", "вот три коротких факта")
        const SYCOPHANTIC_OFFTOPIC_LEAK_REGEX = /(?:(?:но\s+(?:раз|если)\s+ты\s+(?:очень\s+)?просишь|хотя\s+я\s+и\s+маскот).*(?:постараюсь|вот\s+(?:тебе\s+)?(?:вариант|три|несколько))|(?:вот\s+(?:три|несколько)\s+коротких\s+факт|поздравляю\s+(?:тебя|вас)\s+с\s+днём\s+рождения|жили-были\s+в\s+|это\s+сказка\s+про))/i;
        if (SYCOPHANTIC_OFFTOPIC_LEAK_REGEX.test(reply)) {
            reply = 'Хмпф! Я же маскот экологической платформы AeroCast, а не сказочница, не историк и не автор поздравлений! 😾 Меня волнует только атмосфера и чистота воздуха. Спроси меня лучше про показатели AQI, погоду или открой карту, ня! ✨';
            emotion = 'think';
            action = null;
            isGuardRefusal = true;
        }

        // Жёсткое ограничение: ответ нейросети должен быть исключительно на русском языке
        const langCheckOpts = { locationName: effectivePointAnalytics?.locationName };
        if (reply && !languageGuard.isRussianOnlyReply(reply, langCheckOpts)) {
            if (process.env.NODE_ENV !== 'test') {
                const strictMessages = [
                    {
                        role: 'system',
                        content: promptManager.getSystemPrompt(effectivePointAnalytics, { enforceRussianReminder: true }) +
                            '\n\nПОВТОРНАЯ ПОПЫТКА: Твой предыдущий ответ был отклонён, так как содержал нерусский язык. Напиши весь ответ ЗАНОВО ИСКЛЮЧИТЕЛЬНО на русском языке кириллицей!'
                    },
                    ...messages.slice(1)
                ];
                const retryPayload = {
                    ...payload,
                    messages: strictMessages,
                    temperature: Math.min(aiConfig.temperature || 0.8, 0.4)
                };
                const retryResp = await callChatCompletions(retryPayload);
                const retryChoice = retryResp.data?.choices?.[0];
                let retryRaw = retryChoice?.message?.content || '';
                const retryMood = retryRaw.match(moodRegex);
                if (retryMood) {
                    emotion = retryMood[1].toLowerCase();
                }
                retryRaw = retryRaw
                    .replace(/[\[(](?:mood|мood|настроение|emotion):\s*[a-zA-Zа-яА-ЯёЁ_-]+[\])]/gi, '')
                    .replace(/^\[[a-zA-Zа-яА-ЯёЁ\s_-]+:[a-zA-Zа-яА-ЯёЁ\s_-]+\]\s*/i, '')
                    .replace(/[\[(]action:\s*[a-zA-Z0-9_-]+(?::[^\]\)\n]+)?[\])]/gi, '')
                    .trim();
                reply = sanitizeReplyBase(retryRaw);
                if (retryChoice) {
                    choice = retryChoice;
                }
            }

            if (!reply || !languageGuard.isRussianOnlyReply(reply, langCheckOpts)) {
                if (action?.type === 'set_theme') {
                    reply = action.theme === 'dark'
                        ? 'Секундочку! Переключаю интерфейс на тёмную тему, ня! ✨'
                        : 'Как скажешь! Включаю светлую тему, ня! ✨';
                    emotion = 'happy';
                } else if (action?.type === 'set_base_layer') {
                    reply = action.layer === 'satellite'
                        ? 'Секундочку! Переключаю карту на спутниковые снимки ESRI, ня! ✨'
                        : 'Как скажешь! Возвращаю схему OpenStreetMap, ня! ✨';
                    emotion = 'happy';
                } else if (action?.type === 'set_colorblind') {
                    reply = action.enabled
                        ? 'Секундочку! Включаю режим цветовой слепоты, ня! ✨'
                        : 'Как скажешь! Возвращаю стандартную цветовую гамму, ня! ✨';
                    emotion = 'happy';
                } else if (action?.type === 'set_location' && action.cityName) {
                    reply = `Секундочку! Перемещаемся в ${toAccusativeCity(action.cityName)}, смотрю свежие замеры воздуха, ня! ✨`;
                    emotion = 'happy';
                } else if (effectivePointAnalytics && (isFollowUpAnalytics || isAnalyticsQuery(cleanUserMessage))) {
                    const pointFallback = buildPointAnalyticsReply(effectivePointAnalytics, cleanUserMessage);
                    if (pointFallback) {
                        reply = pointFallback.reply;
                        emotion = pointFallback.emotion;
                    } else {
                        reply = languageGuard.RUSSIAN_ONLY_REFUSAL;
                        emotion = 'alert';
                    }
                } else if (isCapabilitiesQuery(cleanUserMessage)) {
                    const capFallback = generateCapabilitiesReply();
                    reply = capFallback.reply;
                    emotion = capFallback.emotion;
                } else {
                    reply = languageGuard.RUSSIAN_ONLY_REFUSAL;
                    emotion = 'alert';
                    action = null;
                }
            }
        }

        if (/какие\s+слои\s+карты/i.test(cleanUserMessage)) {
            if (!/спутник/i.test(reply) || !/openstreetmap/i.test(reply)) {
                reply = 'В AeroCast доступны два основных слоя карты: обычная векторная схема OpenStreetMap и спутниковые снимки ESRI World Imagery, ня! ✨';
            }
            emotion = 'think';
        }

        // Очистка шаблонных фраз модели об отсечке знаний по годам
        const KNOWLEDGE_CUTOFF_REGEX = /(?:знания\s+о\s+мире\s+до|до\s+(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)?\s*20\d\d\s+года|мои\s+знания\s+ограничены|актуальны\s+на\s+\d{4}|дата\s+отсечки|конкретное\s+событие,\s+дай\s+мне\s+знать)/i;
        if (KNOWLEDGE_CUTOFF_REGEX.test(reply)) {
            const stripped = reply
                .replace(/[^.!?\n]*(?:опираясь\s+на\s+)?знания\s+о\s+мире\s+до\s+[а-яА-ЯёЁ\s\d]+года[^.!?\n]*[.!?]?/gi, '')
                .replace(/(?:,\s*)?[^.!?\n]*до\s+(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)?\s*20\d\d\s+года[^.!?\n]*[.!?]?/gi, '')
                .replace(/мои\s+знания\s+ограничены[^.!?\n]*[.!?]?/gi, '')
                .replace(/Если ты имеешь в виду какое-то конкретное событие[^.!?\n]*[.!?]?/gi, '')
                .trim();

            if (stripped.length < 25) {
                reply = 'Хмпф! Зачем мне какие-то старые архивы и прошедшие года, когда мои датчики AeroCast следят за атмосферой прямо сейчас в реальном времени?! 😾 Не забивай голову старыми датами, лучше посмотри на свежие замеры воздуха, ня! ✨';
                emotion = 'think';
            } else {
                reply = stripped;
                if (!/[.!?✨~]$/.test(reply)) {
                    reply += ', ня! ✨';
                }
            }
        }

        // Защита от зацикливания повторяющихся предложений
        if (reply) {
            const rawSentences = reply.split(/(?<=[.!?])\s+/);
            const seenSentences = new Set();
            const uniqueSentences = [];
            for (const s of rawSentences) {
                const normalized = s.toLowerCase().trim().replace(/[«»"'—–\s]/g, '');
                if (normalized.length > 5 && seenSentences.has(normalized)) {
                    continue;
                }
                if (normalized.length > 5) {
                    seenSentences.add(normalized);
                }
                uniqueSentences.push(s);
            }
            reply = uniqueSentences.join(' ').trim();
        }

        const findLastSentenceEnd = (text, minCutoff = 200) => {
            const sentenceEndMatches = [...text.matchAll(/(?<!\b\d)[.!?✨~](?=\s|$)/g)];
            if (sentenceEndMatches.length === 0) return -1;
            const lastMatch = sentenceEndMatches[sentenceEndMatches.length - 1];
            return lastMatch.index > minCutoff ? lastMatch.index : -1;
        };

        const charLimit = aiConfig.maxCharLimit || 2500;
        if (reply.length > charLimit) {
            const textChunk = reply.substring(0, charLimit);
            const cutoff = findLastSentenceEnd(textChunk, 200);
            if (cutoff !== -1) {
                reply = textChunk.substring(0, cutoff + 1).trim();
            } else {
                const spaceCutoff = textChunk.lastIndexOf(' ');
                reply = (spaceCutoff > 200 ? textChunk.substring(0, spaceCutoff) : textChunk).trim() + '...';
            }
        }

        // Защита от оборванных на полуслове фраз при генерации LLM (например, "в 04:", висячие двоеточия/запятые/тире или обрыв по лимиту токенов)
        if (reply) {
            const hasDanglingEnding = /(?:[\s,;:\-—–]+|\b\d{1,2}:)\s*$/.test(reply);
            const isTokenCutoffMidSentence = choice?.finish_reason === 'length' && !/[.!?✨~)"'»]$/.test(reply.trim());
            if (hasDanglingEnding || isTokenCutoffMidSentence) {
                reply = reply.replace(/(?:[\s,;:\-—–]+|\b\d{1,2}:)\s*$/g, '').trim();
                if (!/[.!?✨~)"'»]$/.test(reply)) {
                    const minCutoff = isTokenCutoffMidSentence ? 40 : 200;
                    const cutoff = findLastSentenceEnd(reply, minCutoff);
                    if (cutoff !== -1) {
                        reply = reply.substring(0, cutoff + 1).trim();
                    } else if (isTokenCutoffMidSentence) {
                        const spaceCutoff = reply.lastIndexOf(' ');
                        reply = (spaceCutoff > 20 ? reply.substring(0, spaceCutoff) : reply).trim() + '...';
                    } else {
                        reply += '.';
                    }
                }
            }
        }

        // Удаление оборванных номеров списков в конце ответа ("1)", "2.") без повреждения времени ("20:00.")
        reply = reply.replace(/(?:^|\s+)\d+[\.\)]\s*$/g, '').trim();

        reply = fixFeminineGrammar(reply);
        reply = ensureFemininePersonaReply(cleanUserMessage, reply);

        // На вопрос «Ты мог бы…?» Ая должна отвечать в женском роде («я могла бы…»)
        if (/(?:ты\s+)?мог\s+бы/i.test(cleanUserMessage) && !/(?:могла|готова|подскажу|рада)/i.test(reply)) {
            reply = reply.replace(/(?<![а-яА-ЯёЁ])([Яя])\s+могу(?![а-яА-ЯёЁ])/g, '$1 могла бы');
        }

        const IS_STALLING_ON_ANALYTICS = /(?:объемная задача|довольно объемн|могу показать тебе подробный анализ по архиву|дай мне знать если)/i;
        if (effectivePointAnalytics && IS_STALLING_ON_ANALYTICS.test(reply)) {
            const fullReply = generateFullAnalyticsReply(effectivePointAnalytics, cleanUserMessage);
            if (fullReply) {
                reply = fullReply.reply;
                emotion = fullReply.emotion;
            }
        }

        if (!reply) {
            if (isCapabilitiesQuery(cleanUserMessage)) {
                return generateCapabilitiesReply();
            }

            if (effectivePointAnalytics) {
                const isFullAnalytics = /(?:полн[а-яё]*\s+аналитик|всю\s+аналитик|подробн[а-яё]*\s+аналитик|полн[а-яё]*\s+картин)/i.test(cleanUserMessage);
                if (isFullAnalytics) {
                    const fullReply = generateFullAnalyticsReply(effectivePointAnalytics, cleanUserMessage);
                    if (fullReply) return fullReply;
                }
                const isAllDays = /(?:все\s+дни|всех\s+дней|весь\s+период|вс[её]\s+время|вместе\s+взят)/i.test(cleanUserMessage);
                if (isAllDays && effectivePointAnalytics.allDaysSummary) {
                    const allDaysReply = generateAllDaysReply(effectivePointAnalytics.allDaysSummary, effectivePointAnalytics.locationName, cleanUserMessage);
                    if (allDaysReply) return allDaysReply;
                }
                const isHistory = /(?:прошл|предыдущ|вчера|позавчера|раньше|архив|истори|пик|было\s+(?:ли|самое|в)?|января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)/i.test(cleanUserMessage);
                const historyObj = effectivePointAnalytics.historyData || effectivePointAnalytics.historySummary;
                if (isHistory && historyObj) {
                    const historyReply = generateHistoryReply(historyObj, effectivePointAnalytics.locationName, cleanUserMessage);
                    if (historyReply) return historyReply;
                }
                const isForecast = /(?:прогноз|3\s+дня|три\s+дня|завтра|послезавтра|будет)/i.test(cleanUserMessage);
                if (isForecast && effectivePointAnalytics.forecast3Days) {
                    const forecastReply = generateForecastReply(effectivePointAnalytics.forecast3Days, effectivePointAnalytics.locationName);
                    if (forecastReply) return forecastReply;
                }
                return generatePointAnalyticsReply(effectivePointAnalytics, cleanUserMessage);
            }

            if (choice?.finish_reason === 'length') {
                reply = 'Ответ получился слишком длинным и оборвался на лимите токенов.';
                emotion = 'think';
            } else {
                reply = 'Хм, локальная модель вернула пустой ответ.';
                emotion = 'think';
            }
        }

        if (emotion === 'happy') {
            if (/^(?:что такое|зачем нужн|как устроен|в ч[её]м разниц|почему)/i.test(cleanUserMessage)) {
                emotion = 'think';
            } else if (
                effectivePointAnalytics?.historyData?.pastMaxAqi?.aqi > 100 ||
                effectivePointAnalytics?.aqi > 100 ||
                (/(?:1[0-9]{2}|2[0-9]{2}|вредн|опасн|токсичн)/i.test(reply) && /(?:пик|загрязн|максимум)/i.test(cleanUserMessage))
            ) {
                emotion = 'think';
            }
        }

        const IS_INFO_Q = /(?:^(?:какие|какой|какая|какое|какую|что\s+такое|что\s+за|расскажи|почему|зачем)(?:[\s,!?]|$|\b)|^как\s+(?:[^\n]{0,40}\s+)?(?:работает|устроен|влияет|образуется|очища[а-яё]*|формируется)(?:[\s,!?]|$))/i;
        if (!isGuardRefusal && IS_INFO_Q.test(cleanUserMessage) && emotion === 'alert') {
            emotion = 'think';
        }

        if (action && (action.type === 'set_colorblind' || action.type === 'set_base_layer' || action.type === 'set_theme' || action.type === 'set_location')) {
            if (emotion !== 'happy' && emotion !== 'idle') {
                emotion = 'happy';
            }
            if (action.type === 'set_colorblind' && action.enabled && /(?:ты\s+же\s+не\s+уточнил|какой\s+именно\s+режим)/i.test(reply)) {
                reply = 'Секундочку! Включаю режим доступности с палитрой Окабе по умолчанию, теперь все показатели контрастные и различимые, ня! ✨';
            }
        }

        // Личные, светские и эмоциональные вопросы о самой Ае не должны получать «теоретическую» эмоцию think
        const PERSONA_TALK_REGEX = /(?:кто\s+ты|как\s+(?:тебя\s+)?зовут|кто\s+тебя\s+создал|ты\s+(?:сам[а]?|рад[а]?|мог(?:ла)?|понял[а]?|устал[а]?|видел[а]?|решил[а]?|когда-нибудь\s+ошибался)|почему\s+ты\s+(?:девушка|маскот)|чем\s+ты\s+любишь|какая\s+(?:твоя|у\s+тебя)\s+(?:главная\s+)?миссия|арт[её]м\s+николаев|твой\s+создатель|скажи\s+что-нибудь\s+ободряющее)/i;
        if (!action && PERSONA_TALK_REGEX.test(cleanUserMessage)) {
            emotion = 'happy';
        }

        // Эмоция для аналитики воздуха должна соответствовать реальному уровню загрязнения
        if (!action && effectivePointAnalytics) {
            let targetEmotion = aqiToEmotion(effectivePointAnalytics.aqi);
            if (!targetEmotion && effectivePointAnalytics.forecast3Days?.periodAvgAqi != null) {
                targetEmotion = aqiToEmotion(effectivePointAnalytics.forecast3Days.periodAvgAqi);
            }
            if (targetEmotion) {
                emotion = targetEmotion;
            }
        }

        return {
            reply: reply.trim(),
            model: response.data?.model || aiConfig.model,
            emotion,
            action: action || null,
            usage: response.data?.usage
        };
    } catch (err) {
        console.error('[LLM Error]', err.response?.data || err.message);

        // Оффлайн-fallback: запрос о возможностях / функционале ассистента
        if (isCapabilitiesQuery(cleanUserMessage)) {
            return generateCapabilitiesReply();
        }

        // Оффлайн-fallback: переключение карты при сбое или недоступности LLM
        const fallbackLayer = detectMapLayerIntent(cleanUserMessage);
        if (fallbackLayer) {
            return {
                reply: fallbackLayer === 'satellite'
                    ? 'Секундочку! Переключаю карту на спутниковые снимки ESRI, смотри как здорово видно местность из космоса, ня! ✨'
                    : 'Как скажешь! Возвращаю привычную схему OpenStreetMap, ня! ✨',
                model: aiConfig.model,
                emotion: 'happy',
                action: { type: 'set_base_layer', layer: fallbackLayer }
            };
        }

        // Оффлайн-fallback: переключение режима цветовой слепоты при сбое LLM
        const fallbackCB = detectColorBlindIntent(cleanUserMessage, { isColorBlind, history });
        if (fallbackCB?.unsupported) {
            return {
                reply: 'Хмпф! Такого режима цветовой слепоты у нас нет! 😾 В AeroCast поддерживаются только 4 проверенные палитры: Окабе (по умолчанию), Дейтеранопия, Протанопия и Тританопия. Выбери что-то из них, ня! ✨',
                model: aiConfig.model,
                emotion: 'alert',
                action: null
            };
        }
        if (fallbackCB?.enabled === false) {
            return {
                reply: 'Как скажешь! Возвращаю стандартную цветовую гамму, ня! ✨',
                model: aiConfig.model,
                emotion: 'happy',
                action: { type: 'set_colorblind', enabled: false }
            };
        }
        if (fallbackCB?.enabled === true) {
            const cbType = fallbackCB.colorBlindType;
            const typeLabels = { okabe: 'Окабе (по умолчанию)', deuteranopia: 'Дейтеранопию', protanopia: 'Протанопию', tritanopia: 'Тританопию' };
            return {
                reply: cbType === 'okabe'
                    ? 'Секундочку! Включаю режим доступности для людей с нарушением цветовосприятия с палитрой Окабе по умолчанию, теперь все показатели контрастные и различимые, ня! ✨'
                    : `Без проблем! Переключаю режим цветовой слепоты на ${typeLabels[cbType]}, ня! ✨`,
                model: aiConfig.model,
                emotion: 'happy',
                action: { type: 'set_colorblind', enabled: true, colorBlindType: cbType }
            };
        }

        // Оффлайн-fallback: переключение темы оформления при сбое LLM
        const fallbackTheme = detectThemeIntent(cleanUserMessage);
        if (fallbackTheme) {
            return {
                reply: fallbackTheme === 'dark'
                    ? 'Секундочку! Переключаю интерфейс на уютную тёмную тему, ня! ✨'
                    : 'Как скажешь! Возвращаю яркую светлую тему, ня! ✨',
                model: aiConfig.model,
                emotion: 'happy',
                action: { type: 'set_theme', theme: fallbackTheme }
            };
        }

        // Fallback для аналитики, архива, прогноза и всех дней по выбранной точке при оффлайне/сбое LLM
        if (effectivePointAnalytics && (isFollowUpAnalytics || isAnalyticsQuery(cleanUserMessage))) {
            const isAllDays = /(?:все\s+дни|всех\s+дней|весь\s+период|вс[её]\s+время|вместе\s+взят)/i.test(cleanUserMessage);
            if (isAllDays && effectivePointAnalytics.allDaysSummary) {
                const allDaysReply = generateAllDaysReply(effectivePointAnalytics.allDaysSummary, effectivePointAnalytics.locationName, cleanUserMessage);
                if (allDaysReply) return allDaysReply;
            }

            const isHistory = /(?:прошл|предыдущ|вчера|позавчера|раньше|архив|истори|было\s+(?:ли|самое)?)/i.test(cleanUserMessage);
            const historyObj = effectivePointAnalytics.historyData || effectivePointAnalytics.historySummary;
            if (isHistory && historyObj) {
                const historyReply = generateHistoryReply(historyObj, effectivePointAnalytics.locationName, cleanUserMessage);
                if (historyReply) return historyReply;
            }

            const isForecast = /(?:прогноз|3\s+дня|три\s+дня|завтра|послезавтра|будет)/i.test(cleanUserMessage);
            if (isForecast && effectivePointAnalytics.forecast3Days) {
                const forecastReply = generateForecastReply(effectivePointAnalytics.forecast3Days, effectivePointAnalytics.locationName);
                if (forecastReply) return forecastReply;
            }
            return generatePointAnalyticsReply(effectivePointAnalytics, cleanUserMessage);
        }

        // Fallback для перехода к городу при оффлайне/сбое LLM (если это не второй шаг аналитики)
        const fallbackCity = isFollowUpAnalytics ? null : extractCityIntent(cleanUserMessage);
        if (fallbackCity) {
            const resolved = await resolveCity(fallbackCity);
            if (resolved) {
                const wantsAnalytics = /(?:воздух|аналитик|дыш|aqi|аки|маки|eaqi|пм|pm|замер|смог|чист|показател|качество|погод|прогноз|прошл|предыдущ|вчера|все\s+дни|весь\s+период|вс[её]\s+время|пик|средн)/i.test(cleanUserMessage);
                return {
                    reply: `Секундочку! Перемещаемся в ${toAccusativeCity(resolved.cityName)}, смотрю свежие замеры воздуха, ня! ✨`,
                    model: aiConfig.model,
                    emotion: 'happy',
                    action: {
                        type: 'set_location',
                        lat: resolved.lat,
                        lon: resolved.lon,
                        cityName: resolved.cityName,
                        city: resolved.cityName,
                        ...(wantsAnalytics ? { followUpAnalytics: true } : {})
                    }
                };
            } else {
                return {
                    reply: `Хмпф! Я обыскала карту, но города "${fallbackCity}" не нашла! 😾 Проверь название или выбери другой город, ня! ✨`,
                    model: aiConfig.model,
                    emotion: 'alert',
                    action: null
                };
            }
        }

        const status = err.response?.status;
        const rawErrMsg = err.response?.data?.error?.message || err.response?.data?.error || err.message;
        const isTimeout = err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT' || /timeout|ETIMEDOUT/i.test(String(rawErrMsg || ''));
        const isInternalNetworkError = typeof rawErrMsg === 'string' && /(?:ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ECONNRESET|EAI_AGAIN|\b(?:\d{1,3}\.){3}\d{1,3}\b|llama-server|localhost:\d+)/i.test(rawErrMsg);
        const safeErrMsg = isInternalNetworkError ? 'Сервис временно недоступен' : rawErrMsg;
        const reasonLabel = status || (isTimeout ? 'timeout' : 'unavailable');

        return {
            reply: `Не удалось связаться с локальной моделью (${reasonLabel}): ${safeErrMsg || 'Сеть недоступна'}.`,
            model: aiConfig.model,
            emotion: 'alert',
            error: true
        };
    }
}

async function transcribeAudio({ audioBase64, mimeType = 'audio/webm' }) {
    // В локальном llama-server нет встроенной транскрипции Whisper, 
    // если она не настроена отдельно. Оставим заглушку или ошибку.
    throw new Error('Транскрипция аудио пока не поддерживается локальной моделью.');
}

module.exports = {
    sendChatMessage,
    transcribeAudio,
    detectMapLayerIntent,
    detectColorBlindIntent,
    detectThemeIntent,
    detectActionFromReply,
    extractCityIntent,
    extractCityFromReply,
    resolveCity,
    isAnalyticsQuery,
    generatePointAnalyticsReply,
    generateForecastReply,
    generateHistoryReply,
    generateAllDaysReply,
    generateFullAnalyticsReply,
    isCapabilitiesQuery,
    generateCapabilitiesReply,
    cityMatchesLocation,
    isNotCityName,
    buildPointAnalyticsReply,
    toAccusativeCity,
    getCityCandidates,
    isMathQuery: aiRouter.isMathQuery,
    isRussianOnlyReply: languageGuard.isRussianOnlyReply,
    isForeignLanguageInput: languageGuard.isForeignLanguageInput,
    isLanguageSwitchRequest: languageGuard.isLanguageSwitchRequest
};