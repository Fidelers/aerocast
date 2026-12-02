// tests/utils/timeUtils.timezone.test.js – привязка отображения времени к поясу пользователя
//
// Контракт: сервер отдаёт почасовые метки в UTC (строки "ГГГГ-ММ-ДДTЧЧ:00" без смещения).
// Фронтенд обязан интерпретировать их как UTC и показывать в часовом поясе браузера
// конкретного пользователя: двое пользователей в разных поясах видят один и тот же
// момент времени с разными локальными метками.
import { describe, it, expect, afterEach } from 'vitest';
import {
    parseIsoTimeString,
    groupTimesByDay,
    findDefaultTimeIndex,
    isForecastTime,
    formatSelectedTimeInfo
} from '../../src/utils/timeUtils.js';

describe('timeUtils: часовой пояс пользователя', () => {
    afterEach(() => {
        // Базовый пояс тестового окружения (см. tests/setup.js)
        process.env.TZ = 'UTC';
    });

    describe('parseIsoTimeString: метка без смещения = UTC', () => {
        it('в часовом поясе UTC метка отображается без сдвига', () => {
            process.env.TZ = 'UTC';
            expect(parseIsoTimeString('2026-12-02T12:00')).toEqual({
                dateStr: '2026-12-02',
                timeLabel: '12:00',
                hour: 12
            });
        });

        it('в Asia/Novokuznetsk (UTC+7) тот же момент смещается на +7 часов', () => {
            process.env.TZ = 'Asia/Novokuznetsk';
            expect(parseIsoTimeString('2026-12-02T12:00')).toEqual({
                dateStr: '2026-12-02',
                timeLabel: '19:00',
                hour: 19
            });
        });

        it('в America/New_York (UTC-5) тот же момент смещается на -5 часов', () => {
            process.env.TZ = 'America/New_York';
            expect(parseIsoTimeString('2026-12-02T12:00')).toEqual({
                dateStr: '2026-12-02',
                timeLabel: '07:00',
                hour: 7
            });
        });

        it('два пользователя в разных поясах видят один и тот же момент по-разному', () => {
            process.env.TZ = 'Asia/Novokuznetsk';
            const novokuznetsk = parseIsoTimeString('2026-12-02T12:00');

            process.env.TZ = 'America/New_York';
            const newYork = parseIsoTimeString('2026-12-02T12:00');

            expect(novokuznetsk.timeLabel).toBe('19:00');
            expect(newYork.timeLabel).toBe('07:00');
        });

        it('переносит дату, если в поясе пользователя уже или ещё другие сутки', () => {
            process.env.TZ = 'Asia/Novokuznetsk';
            // 20:00 UTC -> 03:00 следующих суток в Новокузнецке
            expect(parseIsoTimeString('2026-12-02T20:00')).toEqual({
                dateStr: '2026-12-03',
                timeLabel: '03:00',
                hour: 3
            });

            process.env.TZ = 'America/New_York';
            // 02:00 UTC -> 21:00 предыдущих суток в Нью-Йорке
            expect(parseIsoTimeString('2026-12-02T02:00')).toEqual({
                dateStr: '2026-12-01',
                timeLabel: '21:00',
                hour: 21
            });
        });

        it('учитывает явное смещение в строке, если оно задано', () => {
            process.env.TZ = 'UTC';
            expect(parseIsoTimeString('2026-12-02T12:00:00+03:00').timeLabel).toBe('09:00');
            expect(parseIsoTimeString('2026-12-02T12:00:00Z').timeLabel).toBe('12:00');
        });

        it('по-прежнему возвращает null для некорректных значений', () => {
            process.env.TZ = 'Asia/Novokuznetsk';
            expect(parseIsoTimeString('not-a-date')).toBeNull();
            expect(parseIsoTimeString('2026-15-01T12:00')).toBeNull();
            expect(parseIsoTimeString(null)).toBeNull();
            expect(parseIsoTimeString(12345)).toBeNull();
        });
    });

    describe('группировка суток и статусы времени в поясе пользователя', () => {
        const timeArray = ['2026-12-01T22:00', '2026-12-02T10:00'];

        it('в UTC метки попадают в разные календарные дни', () => {
            process.env.TZ = 'UTC';
            const ref = new Date('2026-12-02T12:00:00Z');
            const days = groupTimesByDay(timeArray, ref, 1);
            expect(days.map((d) => d.dateStr)).toEqual(['2026-12-01', '2026-12-02']);
            expect(days[0].isPast).toBe(true);
            expect(days[1].isToday).toBe(true);
        });

        it('в Asia/Novokuznetsk те же метки — один локальный день', () => {
            process.env.TZ = 'Asia/Novokuznetsk';
            // 22:00 UTC -> 05:00 02.12 локально; 10:00 UTC -> 17:00 02.12 локально
            const ref = new Date('2026-12-02T12:00:00Z'); // 19:00 локально
            const days = groupTimesByDay(timeArray, ref, 1);
            expect(days.map((d) => d.dateStr)).toEqual(['2026-12-02']);
            expect(days[0].isToday).toBe(true);
            expect(days[0].hours.map((h) => h.timeLabel)).toEqual(['05:00', '17:00']);
        });

        it('findDefaultTimeIndex ищет текущий час по локальному времени пользователя', () => {
            process.env.TZ = 'Asia/Novokuznetsk';
            // Локальное «сейчас» пользователя: 19:00 02.12 (12:00 UTC)
            const ref = new Date('2026-12-02T12:00:00Z');
            const times = ['2026-12-02T09:00', '2026-12-02T12:00', '2026-12-02T15:00'];
            // 12:00 UTC = 19:00 локально -> точное совпадение
            expect(findDefaultTimeIndex(times, ref, 1)).toBe(1);
        });

        it('isForecastTime сравнивает метку с локальным «сейчас» пользователя', () => {
            process.env.TZ = 'America/New_York';
            // Сейчас в Нью-Йорке 07:00 (12:00 UTC)
            const ref = new Date('2026-12-02T12:00:00Z');
            // 13:00 UTC = 08:00 локально -> прогноз
            expect(isForecastTime('2026-12-02T13:00', ref)).toBe(true);
            // 11:00 UTC = 06:00 локально -> не прогноз
            expect(isForecastTime('2026-12-02T11:00', ref)).toBe(false);
        });

        it('formatSelectedTimeInfo подписывает метку локальным временем пользователя', () => {
            process.env.TZ = 'Asia/Novokuznetsk';
            const ref = new Date('2026-12-02T12:00:00Z'); // 19:00 локально
            const info = formatSelectedTimeInfo('2026-12-02T12:00', ref);
            expect(info.kind).toBe('current');
            expect(info.timeLabel).toBe('19:00');
            expect(info.label).toContain('в 19:00');
        });
    });
});
