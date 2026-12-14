const aiService = require('../services/aiService');
const aiConfig = require('../config/aiConfig');

const MAX_MESSAGE_LENGTH = 4000;
const MAX_HISTORY_ITEMS = 20;
const MAX_HISTORY_ITEM_LENGTH = 4000;
const MAX_AUDIO_BASE64_LENGTH = 14 * 1024 * 1024;
const ALLOWED_AUDIO_MIME_REGEX = /^audio\/(webm|wav|ogg|mp4|mpeg|aac)(?:;\s*codecs=[\w.,-]+)?$/i;

function sanitizeHistoryText(raw) {
    const str = typeof raw === 'string' ? raw : String(raw ?? '');
    return str
        .replace(/<\|(?:im_start|im_end|system|user|assistant|endoftext)\|>/gi, '')
        .replace(/[\[(](?:mood|мood|настроение|emotion|action):[^\]\)\n]+[\])]/gi, '')
        .replace(/^\s*(?:###\s*)?(?:system|developer|assistant|\[system\])\s*:\s*/gim, '')
        .trim()
        .slice(0, MAX_HISTORY_ITEM_LENGTH);
}

function sanitizeHistory(rawHistory) {
    if (!Array.isArray(rawHistory)) return [];
    return rawHistory
        .slice(-MAX_HISTORY_ITEMS)
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
            role: item.role === 'assistant' ? 'assistant' : 'user',
            content: sanitizeHistoryText(item.content)
        }));
}

async function handleChat(req, res) {
    const body = (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) ? req.body : {};
    const ctx = (body.appContext && typeof body.appContext === 'object') ? body.appContext : {};
    const message = body.message;
    const history = body.history !== undefined ? body.history : ctx.history;
    const currentLayer = body.currentLayer || ctx.currentLayer;
    const isColorBlind = body.isColorBlind !== undefined ? body.isColorBlind : ctx.isColorBlind;
    const colorBlindType = body.colorBlindType || ctx.colorBlindType;
    const theme = body.theme || ctx.theme;
    const pointAnalytics = body.pointAnalytics || ctx.pointAnalytics;
    const isFollowUpAnalytics = body.isFollowUpAnalytics !== undefined ? body.isFollowUpAnalytics : ctx.isFollowUpAnalytics;

    if (!message || typeof message !== 'string' || !message.trim()) {
        return res.status(400).json({ error: 'Поле message обязательно и не должно быть пустым.' });
    }

    const trimmedMessage = message.trim();
    if (trimmedMessage.length > MAX_MESSAGE_LENGTH) {
        return res.status(400).json({ error: `Сообщение слишком длинное (максимум ${MAX_MESSAGE_LENGTH} символов).` });
    }

    try {
        const result = await aiService.sendChatMessage({
            userMessage: trimmedMessage,
            history: sanitizeHistory(history),
            currentLayer,
            isColorBlind,
            colorBlindType,
            theme,
            pointAnalytics: (pointAnalytics && typeof pointAnalytics === 'object' && !Array.isArray(pointAnalytics))
                ? pointAnalytics
                : undefined,
            isFollowUpAnalytics: Boolean(isFollowUpAnalytics)
        });

        res.json({
            reply: result.reply,
            model: result.model,
            emotion: result.emotion || 'idle',
            action: result.action || null,
            timestamp: Date.now()
        });
    } catch (err) {
        console.error('aiController error:', err);
        res.status(500).json({ error: 'Внутренняя ошибка AI модуля' });
    }
}

async function handleTranscribe(req, res) {
    const body = (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) ? req.body : {};
    const { audio, mimeType } = body;

    if (!audio || typeof audio !== 'string' || !audio.trim()) {
        return res.status(400).json({ error: 'Поле audio обязательно и должно содержать base64-строку.' });
    }

    const trimmedAudio = audio.trim();
    if (trimmedAudio.length > MAX_AUDIO_BASE64_LENGTH) {
        return res.status(400).json({ error: 'Аудиофайл превышает допустимый размер.' });
    }

    const resolvedMime = mimeType || 'audio/webm';
    if (typeof resolvedMime !== 'string' || !ALLOWED_AUDIO_MIME_REGEX.test(resolvedMime.trim())) {
        return res.status(400).json({ error: 'Неподдерживаемый MIME-тип аудио.' });
    }

    try {
        const text = await aiService.transcribeAudio({
            audioBase64: trimmedAudio,
            mimeType: resolvedMime.trim()
        });

        res.json({
            text,
            timestamp: Date.now()
        });
    } catch (err) {
        console.error('aiController transcribe error:', err.message);
        res.status(500).json({ error: err.message || 'Ошибка транскрипции аудио' });
    }
}

function getStatus(req, res) {
    res.json({
        status: 'ok',
        model: aiConfig.model,
        hasApiKey: Boolean(aiConfig.apiKey && aiConfig.apiKey.trim().length > 5)
    });
}

module.exports = {
    handleChat,
    handleTranscribe,
    getStatus
};
