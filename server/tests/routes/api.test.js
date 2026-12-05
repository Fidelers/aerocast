const express = require('express');
const request = require('supertest');

const apiRoutes = require('../../routes/api');
const airController = require('../../controllers/airController');
const searchController = require('../../controllers/searchController');

jest.mock('../../controllers/airController', () => ({
    getAirQuality: jest.fn()
}));
jest.mock('../../controllers/searchController', () => ({
    search: jest.fn()
}));

const airQualityData = {
    latitude: 55.75,
    longitude: 37.61,
    timezone: 'GMT',
    utc_offset_seconds: 0,
    elevation: 180,
    used_source: 'open-meteo',
    hourly_units: {
        time: 'iso8601',
        pm10: 'μg/m³',
        pm2_5: 'μg/m³',
        european_aqi: 'EAQI'
    },
    hourly: {
        time: ['2026-09-22T10:00', '2026-09-22T11:00'],
        pm10: [12, 14],
        pm2_5: [5, 6],
        european_aqi: [20, 25]
    }
};

const searchResults = [
    { lat: '55.75583', lon: '37.61778', display_name: 'Москва, Москва, Россия' },
    { lat: '59.93863', lon: '30.31413', display_name: 'Санкт-Петербург, Санкт-Петербург, Россия' }
];

function airQualityHandler(req, res) {
    const { lat, lon } = req.query;
    const invalid = lat === undefined || lon === undefined ||
        lat === '' || lon === '' ||
        Number.isNaN(Number(lat)) || Number.isNaN(Number(lon));

    if (invalid) {
        return res.status(400).json({ error: 'Missing lat or lon parameters' });
    }
    return res.json(airQualityData);
}

function searchHandler(req, res) {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q === '') {
        return res.status(400).json({ error: 'Missing query parameter q' });
    }
    return res.json(searchResults);
}

function createApp() {
    const app = express();
    app.use(express.json());
    app.use('/api', apiRoutes);
    app.get('/ping', (req, res) => {
        res.json({ message: 'Бэкенд на связи!' });
    });
    return app;
}

describe('Routes: API', () => {
    let app;

    beforeEach(() => {
        jest.clearAllMocks();

        airController.getAirQuality.mockImplementation(airQualityHandler);
        searchController.search.mockImplementation(searchHandler);

        app = createApp();
    });
    describe('GET /ping', () => {
        it('должен возвращать 200 и сообщение «Бэкенд на связи!»', async () => {
            const res = await request(app).get('/ping');

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ message: 'Бэкенд на связи!' });
        });
    });

    describe('GET /api/air-quality', () => {
        it('должен возвращать 200 с нормализованными данными о качестве воздуха', async () => {
            const res = await request(app)
                .get('/api/air-quality')
                .query({ lat: '55.75', lon: '37.61', source: 'auto' });

            expect(res.status).toBe(200);
            expect(res.body).toEqual(airQualityData);
            expect(airController.getAirQuality).toHaveBeenCalledTimes(1);
        });

        it('должен передавать контроллеру query-параметры lat, lon и source', async () => {
            let receivedQuery = null;
            airController.getAirQuality.mockImplementation((req, res) => {
                receivedQuery = { ...req.query };
                return res.json(airQualityData);
            });

            await request(app)
                .get('/api/air-quality')
                .query({ lat: '55.75', lon: '37.61', source: 'open-weather-map' });

            expect(receivedQuery).toEqual({
                lat: '55.75',
                lon: '37.61',
                source: 'open-weather-map'
            });
        });

        it('должен возвращать 400, если lat и lon отсутствуют', async () => {
            const res = await request(app).get('/api/air-quality');

            expect(res.status).toBe(400);
            expect(res.body).toEqual({ error: 'Missing lat or lon parameters' });
        });

        it('должен возвращать 400, если координата — не число', async () => {
            const res = await request(app)
                .get('/api/air-quality')
                .query({ lat: 'abc', lon: '37.61' });

            expect(res.status).toBe(400);
            expect(res.body).toEqual({ error: 'Missing lat or lon parameters' });
        });

        it('должен возвращать 400, если координата — пустая строка', async () => {
            const res = await request(app)
                .get('/api/air-quality')
                .query({ lat: '55.75', lon: '' });

            expect(res.status).toBe(400);
            expect(res.body).toEqual({ error: 'Missing lat or lon parameters' });
        });

        it('должен возвращать 500, если исчерпаны все источники и офлайн-резерв пуст', async () => {
            airController.getAirQuality.mockImplementation((req, res) => {
                res.status(500).json({
                    error: 'Failed to fetch air quality data and no offline cache available'
                });
            });

            const res = await request(app)
                .get('/api/air-quality')
                .query({ lat: '55.75', lon: '37.61' });

            expect(res.status).toBe(500);
            expect(res.body).toEqual({
                error: 'Failed to fetch air quality data and no offline cache available'
            });
        });

        it('должен возвращать 500, если контроллер выбрасывает исключение', async () => {
            airController.getAirQuality.mockRejectedValue(
                new Error('primary and backup are down')
            );

            const res = await request(app)
                .get('/api/air-quality')
                .query({ lat: '55.75', lon: '37.61' });

            expect(res.status).toBe(500);
        });
    });

    describe('GET /api/search', () => {
        it('должен возвращать 200 со списком найденных населённых пунктов', async () => {
            const res = await request(app)
                .get('/api/search')
                .query({ q: 'Москва' });

            expect(res.status).toBe(200);
            expect(res.body).toEqual(searchResults);
            expect(searchController.search).toHaveBeenCalledTimes(1);
        });

        it('должен передавать контроллеру параметр q', async () => {
            let receivedQ = null;
            searchController.search.mockImplementation((req, res) => {
                receivedQ = req.query.q;
                return res.json(searchResults);
            });

            await request(app).get('/api/search').query({ q: 'Санкт-Петербург' });

            expect(receivedQ).toBe('Санкт-Петербург');
        });

        it('должен возвращать 400, если q отсутствует', async () => {
            const res = await request(app).get('/api/search');

            expect(res.status).toBe(400);
            expect(res.body).toEqual({ error: 'Missing query parameter q' });
        });

        it('должен возвращать 400, если q — пустая строка', async () => {
            const res = await request(app).get('/api/search').query({ q: '' });

            expect(res.status).toBe(400);
            expect(res.body).toEqual({ error: 'Missing query parameter q' });
        });

        it('должен возвращать 400, если q состоит только из пробелов', async () => {
            const res = await request(app).get('/api/search').query({ q: '   ' });

            expect(res.status).toBe(400);
            expect(res.body).toEqual({ error: 'Missing query parameter q' });
        });

        it('должен возвращать 500, если контроллер выбрасывает исключение', async () => {
            searchController.search.mockRejectedValue(new Error('timeout of 1000ms exceeded'));

            const res = await request(app).get('/api/search').query({ q: 'Москва' });

            expect(res.status).toBe(500);
        });
    });

    describe('GET /api/air (псевдоним /api/air-quality)', () => {
        it('должен обрабатываться тем же контроллером getAirQuality', async () => {
            const res = await request(app)
                .get('/api/air')
                .query({ lat: '55.75', lon: '37.61' });

            expect(res.status).toBe(200);
            expect(res.body).toEqual(airQualityData);
            expect(airController.getAirQuality).toHaveBeenCalledTimes(1);
        });

        it('должен передавать параметры lat, lon и source в контроллер', async () => {
            let receivedQuery = null;
            airController.getAirQuality.mockImplementation((req, res) => {
                receivedQuery = { ...req.query };
                return res.json(airQualityData);
            });

            await request(app)
                .get('/api/air')
                .query({ lat: '55.75', lon: '37.61', source: 'auto' });

            expect(receivedQuery).toEqual({ lat: '55.75', lon: '37.61', source: 'auto' });
        });

        it('должен возвращать 400 при отсутствии координат', async () => {
            const res = await request(app).get('/api/air');
            expect(res.status).toBe(400);
            expect(res.body).toEqual({ error: 'Missing lat or lon parameters' });
        });
    });

    describe('Неизвестные маршруты API', () => {
        it('должен возвращать 404 для несуществующих маршрутов API', async () => {
            const res = await request(app).get('/api/non-existent-endpoint');
            expect(res.status).toBe(404);
        });
    });

    describe('Инициализация маршрутов (ветвление)', () => {
        it('должен монтировать airController.getAirData на GET /air, если метод реализован в контроллере', async () => {
            let appWithAirData;
            jest.isolateModules(() => {
                const airCtrl = require('../../controllers/airController');
                airCtrl.getAirData = jest.fn((req, res) => res.json({ message: 'custom air handler' }));
                const freshApiRoutes = require('../../routes/api');
                const testApp = express();
                testApp.use(express.json());
                testApp.use('/api', freshApiRoutes);
                appWithAirData = testApp;
            });

            const res = await request(appWithAirData).get('/api/air');
            expect(res.status).toBe(200);
            expect(res.body).toEqual({ message: 'custom air handler' });
        });

        it('должен логировать предупреждение и продолжать работу, если gridAirController недоступен', async () => {
            const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
            let appWithGridFail;
            jest.isolateModules(() => {
                jest.mock('../../controllers/gridAirController', () => {
                    throw new Error('Module not found');
                });
                const freshApiRoutes = require('../../routes/api');
                const testApp = express();
                testApp.use(express.json());
                testApp.use('/api', freshApiRoutes);
                appWithGridFail = testApp;
            });

            expect(warnSpy).toHaveBeenCalledWith(
                'gridAirController is not yet available:',
                'Module not found'
            );
            const res = await request(appWithGridFail).get('/api/non-existent-grid');
            expect(res.status).toBe(404);
            warnSpy.mockRestore();
        });

        it('должен монтировать locateByIp на GET /locate-me, если метод реализован в контроллере', async () => {
            let appWithLocate;
            jest.isolateModules(() => {
                const airCtrl = require('../../controllers/airController');
                airCtrl.locateByIp = jest.fn((req, res) => res.json({ latitude: 55.75, longitude: 37.61, city: 'Москва' }));
                const freshApiRoutes = require('../../routes/api');
                const testApp = express();
                testApp.use(express.json());
                testApp.use('/api', freshApiRoutes);
                appWithLocate = testApp;
            });

            const res = await request(appWithLocate).get('/api/locate-me');
            expect(res.status).toBe(200);
            expect(res.body).toEqual({ latitude: 55.75, longitude: 37.61, city: 'Москва' });
        });

        it('должен корректно инициализироваться, если gridAirController возвращает null', async () => {
            let testApp;
            jest.isolateModules(() => {
                jest.mock('../../controllers/gridAirController', () => null);
                const freshApiRoutes = require('../../routes/api');
                testApp = express();
                testApp.use(express.json());
                testApp.use('/api', freshApiRoutes);
            });

            const res = await request(testApp).get('/api/air-quality/grid');
            expect(res.status).toBe(404);
        });

        it('должен пропускать регистрацию grid маршрутов, если функции не реализованы в gridAirController', async () => {
            let testApp;
            jest.isolateModules(() => {
                jest.mock('../../controllers/gridAirController', () => ({}));
                const freshApiRoutes = require('../../routes/api');
                testApp = express();
                testApp.use(express.json());
                testApp.use('/api', freshApiRoutes);
            });

            const resMacro = await request(testApp).get('/api/air-quality/grid/macro');
            expect(resMacro.status).toBe(404);
            const resMicro = await request(testApp).get('/api/air-quality/grid/micro');
            expect(resMicro.status).toBe(404);
            const resGrid = await request(testApp).get('/api/air-quality/grid');
            expect(resGrid.status).toBe(404);
            const resDel = await request(testApp).delete('/api/cache/grid');
            expect(resDel.status).toBe(404);
        });

        it('блокирует DELETE /api/cache/grid в production без ADMIN_API_KEY (403)', async () => {
            const prevEnv = process.env.NODE_ENV;
            const prevKey = process.env.ADMIN_API_KEY;
            process.env.NODE_ENV = 'production';
            delete process.env.ADMIN_API_KEY;
            try {
                const res = await request(app).delete('/api/cache/grid');
                expect(res.status).toBe(403);
            } finally {
                process.env.NODE_ENV = prevEnv;
                if (prevKey !== undefined) process.env.ADMIN_API_KEY = prevKey;
            }
        });
    });
});
