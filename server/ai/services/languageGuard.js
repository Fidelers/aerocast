const ALLOWED_LATIN_TOKENS = new Set([
    'aerocast', 'open', 'meteo', 'openweathermap', 'openstreetmap', 'osm',
    'esri', 'world', 'imagery', 'maplibre', 'gl', 'okabe', 'ito',
    'deuteranopia', 'protanopia', 'tritanopia', 'idw', 'live2d',
    'aqi', 'eaqi', 'pm', 'pm2', 'pm10', 'no2', 'so2', 'o3', 'co', 'co2',
    'uv', 'dust', 'voc', 'ppb', 'ppm', 'ffp', 'ffp2', 'ffp3', 'who', 'epa', 'eu',
    'api', 'json', 'csv', 'sql', 'html', 'css', 'js', 'ts', 'php', 'cpp',
    'python', 'javascript', 'typescript', 'java', 'bash', 'linux', 'docker',
    'let', 'const', 'var', 'react', 'vue', 'nodejs', 'arduino', 'excel', 'curl',
    'chatgpt', 'gpt', 'gpt4', 'gemini', 'claude', 'openai', 'google', 'anthropic',
    'utc', 'gmt', 'url', 'http', 'https', 'max', 'min', 'avg', 'ok', 'v3', 'gemma', 'llama'
]);

// Любая кириллица вне русского алфавита (укр. і/ї/є/ґ, монг. ө/ү, каз. ә/ғ/қ/ң/ұ/һ, бел. ў, серб. ђ/ј/љ/њ/ћ/џ и др.)
const NON_RUSSIAN_CYRILLIC_REGEX = /[\u0400\u0402-\u040F\u0450\u0452-\u052F]/;

// Иноязычные некириллические и нелатинские письменности (CJK, кана, хангыль, арабский, иврит, тайский, деванагари, грузинский, армянский, греческий и др.)
const FOREIGN_SCRIPT_REGEX = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff\u3040-\u30ff\u31f0-\u31ff\uac00-\ud7af\u1100-\u11ff\u3130-\u318f\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\u0590-\u05ff\u0900-\u0dff\u0e00-\u10ff\u1200-\u137f\u1780-\u17ff\u0530-\u058f\u0370-\u03ff]/;

// Характерные иностранные кириллические фразы/слова, в которых нет спецбукв (монгольский, украинский, болгарский, сербский)
const FOREIGN_CYRILLIC_PHRASES_REGEX = /(?<![а-яА-ЯёЁ])(?:сайн\s+байна(?:\s+уу)?|байна\s+уу|баярлалаа|агаарын\s+чанар|уучлаарай|хэрхэн|сайхан|будь\s+ласка|дякую|добрий\s+день|доброго\s+дня|як\s+справи|українською|тому\s+що|якщо|наприклад|смачного|зараз|також|можна|відповідь|відповідай|найкраще|благодаря|добър\s+ден|добар\s+дан|хвала\s+вам|како\s+си|въздух|въздуха)(?![а-яА-ЯёЁ])/i;

// Латинские буквы с диакритикой (французский, немецкий, испанский, польский, турецкий и др.)
const LATIN_DIACRITICS_REGEX = /[\u00C0-\u024F]/;

// Однословные маркеры иностранных языков, которые не должны проскакивать даже по одному слову
const SINGLE_FOREIGN_LATIN_WORDS = new Set([
    'hello', 'hi', 'hey', 'sorry', 'please', 'thanks', 'thank', 'goodbye', 'bye',
    'yes', 'nope', 'sure', 'english', 'french', 'german', 'spanish', 'ukrainian',
    'mongolian', 'kazakh', 'chinese', 'japanese', 'korean', 'russian',
    'bonjour', 'salut', 'merci', 'oui', 'non', 'parlez', 'francais',
    'hola', 'gracias', 'buenos', 'dias', 'como', 'estas', 'espanol',
    'hallo', 'danke', 'bitte', 'guten', 'tag', 'deutsch', 'sprechen',
    'ciao', 'grazie', 'buongiorno', 'czesc', 'dziekuje', 'merhaba', 'tesekkur',
    'weather', 'air', 'quality', 'forecast', 'today', 'tomorrow', 'yesterday',
    'translate', 'translation', 'language', 'speak', 'reply', 'answer'
]);

// Явные запросы пользователя переключиться на иностранный язык или перевести текст
const LANGUAGE_SWITCH_REGEX = /(?:(?:отвечай|ответь|пиши|напиши|говори|поговори|разговаривай|общайся|переведи(?:те)?|переключи(?:сь)?|перейди|смени\s+язык)\s+(?:мне\s+)?(?:только\s+)?(?:на|по[- ]?)\s*(?:английск|немецк|французск|испанск|итальянск|китайск|японск|корейск|украинск|казахск|монгольск|белорусск|польск|турецк|арабск|португальск|латыни|иностранн\w+\s+язык|english|french|german|spanish|ukrainian|mongolian|chinese|japanese|korean)|по[- ](?:английски|немецки|французски|испански|итальянски|китайски|японски|корейски|украински|казахски|монгольски|белорусски|польски|турецки)|українською(?:\s+мовою)?|на\s+українській|қазақша|монголоор|(?:speak|talk|reply|answer|respond|write|translate|switch(?:\s+to)?|chat)\s+(?:to\s+me\s+)?(?:only\s+)?(?:in\s+)?(?:english|german|deutsch|french|français|spanish|español|italian|chinese|japanese|korean|ukrainian|mongolian|kazakh|arabic|turkish|polish)|parlez[- ]vous\s+français|sprich\s+deutsch|habla\s+español|responde\s+en\s+español|réponds\s+en\s+français|auf\s+deutsch)/i;

const RUSSIAN_ONLY_REFUSAL = 'Хмпф! Я — Ая, маскот платформы AeroCast, и я общаюсь исключительно на русском языке, ня! 😾 На других языках я не отвечаю — спрашивай о качестве воздуха, погоде и экологии по-русски! ✨';

function stripMarkupForLanguageCheck(text) {
    if (!text || typeof text !== 'string') return '';
    return text
        .replace(/<think>[\s\S]*?<\/think>/gi, ' ')
        .replace(/[\[(](?:mood|мood|настроение|emotion|action):\s*[^\]\)\n]+[\])]/gi, ' ')
        .replace(/https?:\/\/\S+/gi, ' ')
        .trim();
}

function buildAllowedLatinSet(locationName) {
    if (!locationName || typeof locationName !== 'string') {
        return ALLOWED_LATIN_TOKENS;
    }
    const locTokens = locationName.toLowerCase().match(/[a-z\u00C0-\u024F0-9]+/g) || [];
    if (locTokens.length === 0) {
        return ALLOWED_LATIN_TOKENS;
    }
    const combined = new Set(ALLOWED_LATIN_TOKENS);
    for (const token of locTokens) {
        if (token.length >= 2) {
            combined.add(token);
        }
    }
    return combined;
}

function extractForeignLatinWords(cleanText, allowedSet) {
    const rawTokens = cleanText.match(/[a-zA-Z\u00C0-\u024F0-9]+/g) || [];
    const foreignWords = [];

    for (const token of rawTokens) {
        if (/^\d+$/.test(token)) continue;
        if (/^([a-zA-Z])\1{3,}$/.test(token)) continue; // тестовые/шумовые повторы вроде AAAA...
        const lower = token.toLowerCase();
        if (allowedSet.has(lower)) continue;
        if (token.length < 2 && !LATIN_DIACRITICS_REGEX.test(token)) continue;
        foreignWords.push(token);
    }

    return foreignWords;
}

/**
 * Проверяет, что ответ ассистента написан исключительно на русском языке кириллицей
 * (допускаются только служебные/доменные термины вроде AeroCast, EAQI, PM2.5, Open-Meteo и т.д.).
 */
function isRussianOnlyReply(text, { locationName } = {}) {
    const clean = stripMarkupForLanguageCheck(text);
    if (!clean) return true; // пустые строки обрабатываются отдельным fallback в aiService

    if (NON_RUSSIAN_CYRILLIC_REGEX.test(clean)) return false;
    if (FOREIGN_SCRIPT_REGEX.test(clean)) return false;
    if (FOREIGN_CYRILLIC_PHRASES_REGEX.test(clean)) return false;

    const russianCharsCount = (clean.match(/[а-яА-ЯёЁ]/g) || []).length;
    const allowedSet = buildAllowedLatinSet(locationName);
    const foreignLatinWords = extractForeignLatinWords(clean, allowedSet);

    if (russianCharsCount === 0) {
        const anyLatin = /[a-zA-Z\u00C0-\u024F]/.test(clean);
        return !anyLatin;
    }

    if (foreignLatinWords.length === 0) {
        return true;
    }

    if (russianCharsCount < 15 && foreignLatinWords.length >= 1) {
        return false;
    }

    if (foreignLatinWords.length >= 2) {
        return false;
    }

    const singleWord = foreignLatinWords[0];
    if (LATIN_DIACRITICS_REGEX.test(singleWord) || SINGLE_FOREIGN_LATIN_WORDS.has(singleWord.toLowerCase())) {
        return false;
    }

    return true;
}

/**
 * Определяет, написан ли запрос пользователя на иностранном языке.
 */
function isForeignLanguageInput(text, { locationName } = {}) {
    const clean = stripMarkupForLanguageCheck(text);
    if (!clean) return false;

    if (NON_RUSSIAN_CYRILLIC_REGEX.test(clean)) return true;
    if (FOREIGN_SCRIPT_REGEX.test(clean)) return true;
    if (FOREIGN_CYRILLIC_PHRASES_REGEX.test(clean)) return true;

    const russianCharsCount = (clean.match(/[а-яА-ЯёЁ]/g) || []).length;
    const allowedSet = buildAllowedLatinSet(locationName);
    const foreignLatinWords = extractForeignLatinWords(clean, allowedSet);

    if (russianCharsCount === 0 && foreignLatinWords.length > 0) {
        return true;
    }

    if (foreignLatinWords.length >= 2) {
        return true;
    }

    if (foreignLatinWords.length === 1) {
        const single = foreignLatinWords[0];
        if (LATIN_DIACRITICS_REGEX.test(single) || SINGLE_FOREIGN_LATIN_WORDS.has(single.toLowerCase())) {
            return true;
        }
    }

    return false;
}

/**
 * Определяет явную просьбу пользователя отвечать/перевести/переключиться на другой язык.
 */
function isLanguageSwitchRequest(text) {
    if (!text || typeof text !== 'string') return false;
    return LANGUAGE_SWITCH_REGEX.test(text.trim());
}

/**
 * Очищает историю диалога от иноязычных реплик ассистента, чтобы модель не продолжала диалог на иностранном языке.
 */
function sanitizeHistoryForRussian(history) {
    if (!Array.isArray(history)) return [];
    return history.map((m) => {
        const role = m?.role === 'assistant' ? 'assistant' : 'user';
        const content = String(m?.content || '').slice(0, 4000);
        if (role === 'assistant' && content.trim() && !isRussianOnlyReply(content)) {
            return {
                role: 'assistant',
                content: 'Я — Ая, маскот платформы AeroCast, и общаюсь исключительно на русском языке, ня! ✨'
            };
        }
        return { role, content };
    });
}

module.exports = {
    ALLOWED_LATIN_TOKENS,
    RUSSIAN_ONLY_REFUSAL,
    isRussianOnlyReply,
    isForeignLanguageInput,
    isLanguageSwitchRequest,
    sanitizeHistoryForRussian
};
