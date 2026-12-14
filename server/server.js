require('dotenv').config();

const http = require('http');
const https = require('https');
const axios = require('axios');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

if (axios && axios.defaults) {
    axios.defaults.httpAgent = new http.Agent({ keepAlive: true, maxSockets: 24 });
    axios.defaults.httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 24 });
}

const apiRoutes = require('./routes/api');
const aiModule = require('./ai');
const db = require('./config/db');

const app = express();
const PORT = process.env.PORT || 3000;

if (process.env.TRUST_PROXY) {
    app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : process.env.TRUST_PROXY);
}

app.disable('x-powered-by');
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", 'https://fonts.googleapis.com'],
            fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
            imgSrc: ["'self'", 'data:', 'blob:', 'https://*.tile.openstreetmap.org', 'https://server.arcgisonline.com'],
            connectSrc: ["'self'", 'https://ipwho.is', 'https://ipapi.co', 'https://*.tile.openstreetmap.org', 'https://server.arcgisonline.com'],
            workerSrc: ["'self'", 'blob:'],
            objectSrc: ["'none'"],
            baseUri: ["'self'"],
            frameAncestors: ["'self'"],
            formAction: ["'self'"],
            upgradeInsecureRequests: null
        }
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));

const rawOrigins = [
    process.env.FRONTEND_URL,
    'http://localhost:5173',
    'http://127.0.0.1:5173'
].filter(Boolean);

const allowedOrigins = [...new Set(rawOrigins.map((url) => String(url).trim().replace(/\/+$/, '')))];

app.use(cors({
    origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const cleanOrigin = String(origin).trim().replace(/\/+$/, '');
        const isLocalHost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(cleanOrigin);
        const isLocalIp = /^https?:\/\/(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$/.test(cleanOrigin);
        if (allowedOrigins.includes(cleanOrigin) || isLocalHost || isLocalIp) {
            callback(null, true);
        } else {
            callback(new Error('Not allowed by CORS'));
        }
    }
}));

const rateLimitHandler = (req, res) => {
    res.status(429).json({ error: 'Too many requests, please try again later.' });
};

const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    handler: rateLimitHandler,
    skip: () => process.env.NODE_ENV === 'test'
});

const aiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    handler: rateLimitHandler,
    skip: () => process.env.NODE_ENV === 'test'
});

app.use('/api/ai/transcribe', express.json({ limit: '10mb' }));
app.use(express.json({ limit: '256kb' }));
app.use(express.urlencoded({ extended: true, limit: '256kb' }));

app.use('/api', apiLimiter, apiRoutes);
app.use('/api/ai', aiLimiter, aiModule.routes);

app.get('/ping', (req, res) => {
    res.json({ message: 'Бэкенд на связи!' });
});

//Раздача фронта как статики для VPS
const path = require('path');
const fs = require('fs');
const distPath = process.env.FRONTEND_DIST_PATH
    ? path.resolve(process.env.FRONTEND_DIST_PATH)
    : path.join(__dirname, '..', 'frontend', 'dist');
app.use('/assets', express.static(path.join(distPath, 'assets'), { maxAge: '1y', immutable: true }));
app.use(express.static(distPath));

// Неизвестные /api/* маршруты не должны попадать в SPA-фолбэк
app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
});

// SPA fallback (Express 5): все не-API GET-маршруты отдают index.html
app.get('/{*splat}', (req, res) => {
    const indexFile = path.join(distPath, 'index.html');
    if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
    } else {
        res.status(503).json({ error: 'Frontend not built: frontend/dist missing' });
    }
});

app.use((req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
});

app.use((err, req, res, next) => {
    if (err.message === 'Not allowed by CORS') {
        return res.status(403).json({ error: 'CORS forbidden' });
    }
    if (err.type === 'entity.too.large' || err.status === 413) {
        return res.status(413).json({ error: 'Payload too large' });
    }
    if (err.type === 'entity.parse.failed' || err.status === 400) {
        return res.status(400).json({ error: 'Invalid JSON payload' });
    }
    console.error('Unhandled server error:', err.message || err);
    res.status(500).json({ error: 'Internal server error' });
});

let serverInstance = null;

async function startServer(port = PORT) {
    try {
        await db.initDB();
        return new Promise((resolve, reject) => {
            let server;
            server = app.listen(port, () => {
                serverInstance = server;
                console.log(`Сервер запущен на http://localhost:${port}`);
                resolve(serverInstance);
            });

            server.on('error', (err) => {
                if (err.code === 'EADDRINUSE') {
                    console.error(`\nОшибка: Порт ${port} уже занят другим процессом.`);
                    console.error(`Решение: освободите порт ${port} или укажите свободный в файле .env (например: PORT=${Number(port) + 1})\n`);
                } else {
                    console.error('Ошибка сетевого сервера:', err.message);
                }
                reject(err);
            });
        });
    } catch (error) {
        console.error('Ошибка инициализации сервера или базы данных:', error.message || error);
        throw error;
    }
}

async function stopServer() {
    return new Promise((resolve, reject) => {
        if (serverInstance) {
            serverInstance.close(async (err) => {
                serverInstance = null;
                if (err) return reject(err);
                try {
                    await db.closeDB();
                    resolve();
                } catch (closeErr) {
                    reject(closeErr);
                }
            });
        } else {
            db.closeDB().then(resolve).catch(reject);
        }
    });
}

function handleSignal(signal) {
    console.log(`\nПолучен сигнал ${signal}. Завершение работы...`);
    return stopServer().then(() => {
        console.log('Сервер и соединение с БД успешно закрыты.');
        process.exit(0);
    }).catch((err) => {
        console.error('Ошибка при остановке сервера:', err);
        process.exit(1);
    });
}

function startCli() {
    const startPromise = startServer().catch(() => process.exit(1));

    process.on('SIGINT', () => handleSignal('SIGINT'));
    process.on('SIGTERM', () => handleSignal('SIGTERM'));

    process.on('unhandledRejection', (reason) => {
        console.error('Unhandled Promise Rejection:', reason);
    });

    process.on('uncaughtException', (err) => {
        console.error('Uncaught Exception:', err);
        handleSignal('uncaughtException');
    });

    return startPromise;
}

if (require.main === module || process.env.NODE_ENV === 'cli-test') {
    startCli();
}

module.exports = app;
module.exports.startServer = startServer;
module.exports.stopServer = stopServer;
module.exports.handleSignal = handleSignal;
module.exports.startCli = startCli;
