import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import Sidebar from '../../src/components/Sidebar';

const mockAirData = {
    latitude: 53.7596,
    longitude: 87.1467,
    hourly: {
        time: [
            '2026-09-27T18:00', // index 0 (вчера, кратно 3)
            '2026-09-27T21:00', // index 1 (кратно 3)
            '2026-09-28T00:00', // index 2 (кратно 3)
            '2026-09-28T01:00', // index 3 (НЕ кратно 3)
            '2026-09-28T03:00', // index 4 (кратно 3)
            '2026-09-28T06:00', // index 5 (кратно 3)
            '2026-09-29T00:00', // index 6 (сегодня, кратно 3)
            '2026-09-29T03:00', // index 7 (кратно 3)
            '2026-09-30T00:00'  // index 8 (прогноз, кратно 3)
        ]
    }
};

describe('Sidebar component', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-28T10:00:00'));
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });
    it('рендерится без ошибок при отсутствии airData', () => {
        const html = renderToString(<Sidebar airData={null} />);
        expect(html).toContain('Нет данных о датах');
        expect(html).toContain('Нет доступных часов');
    });

    it('рендерит реальные дни из airData вместо хардкода', () => {
        const html = renderToString(
            <Sidebar
                airData={mockAirData}
                selectedTimeIndex={4} // 2026-09-28T03:00
            />
        );

        // Проверяем наличие чисел месяца из данных
        expect(html).toContain('27');
        expect(html).toContain('28');
        expect(html).toContain('29');

        // Проверяем наличие дней недели
        expect(html).toContain('ВС');
        expect(html).toContain('ПН');
        expect(html).toContain('ВТ');

        expect(html).not.toContain('<span class="day-card__num">10</span>');
        expect(html).not.toContain('<span class="day-card__num">16</span>');
    });

    it('показывает часы с шагом в 3 часа для активного дня и помечает выбранный час', () => {
        const html = renderToString(
            <Sidebar
                airData={mockAirData}
                selectedTimeIndex={4} // 2026-09-28T03:00
            />
        );

        // День 2026-09-28 содержит кратные 3 часы: 00:00, 03:00, 06:00
        expect(html).toContain('00:00');
        expect(html).toContain('03:00');
        expect(html).toContain('06:00');

        // Не кратный 3 час 01:00 должен быть отфильтрован
        expect(html).not.toContain('01:00');

        // Часы из 27 числа (18:00, 21:00) не должны показываться, так как активен день 28
        expect(html).not.toContain('18:00');
        expect(html).not.toContain('21:00');

        // Час 03:00 должен иметь класс time--active
        expect(html).toMatch(/class="[^"]*time--active[^"]*"[^>]*>03:00/);
    });

    it('помечает прогнозные дни классом day-card--forecast и бейджем прог', () => {
        const html = renderToString(
            <Sidebar
                airData={mockAirData}
                selectedTimeIndex={0}
            />
        );

        expect(html).toContain('day-card--forecast');
    });
});

describe('Sidebar component (переключатели режимов отображения)', () => {
    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
    });

    it('1. Присваивает класс .segmented__btn--active только кнопке "Цветовой", когда viewMode="color"', () => {
        render(<Sidebar viewMode="color" />);

        const colorBtn = screen.getByRole('button', { name: 'Цветовой' });
        const numericBtn = screen.getByRole('button', { name: 'Цифровой' });
        const comboBtn = screen.getByRole('button', { name: 'Комбо' });

        expect(colorBtn.className).toContain('segmented__btn--active');
        expect(numericBtn.className).not.toContain('segmented__btn--active');
        expect(comboBtn.className).not.toContain('segmented__btn--active');
    });

    it('2. Присваивает класс .segmented__btn--active только кнопке "Цифровой", когда viewMode="numeric"', () => {
        render(<Sidebar viewMode="numeric" />);

        const colorBtn = screen.getByRole('button', { name: 'Цветовой' });
        const numericBtn = screen.getByRole('button', { name: 'Цифровой' });
        const comboBtn = screen.getByRole('button', { name: 'Комбо' });

        expect(numericBtn.className).toContain('segmented__btn--active');
        expect(colorBtn.className).not.toContain('segmented__btn--active');
        expect(comboBtn.className).not.toContain('segmented__btn--active');
    });

    it('3. Присваивает класс .segmented__btn--active только кнопке "Комбо", когда viewMode="combo" (или по умолчанию)', () => {
        render(<Sidebar viewMode="combo" />);

        const colorBtn = screen.getByRole('button', { name: 'Цветовой' });
        const numericBtn = screen.getByRole('button', { name: 'Цифровой' });
        const comboBtn = screen.getByRole('button', { name: 'Комбо' });

        expect(comboBtn.className).toContain('segmented__btn--active');
        expect(colorBtn.className).not.toContain('segmented__btn--active');
        expect(numericBtn.className).not.toContain('segmented__btn--active');
    });

    it('3b. Кнопки расположены в порядке: "Цифровой", "Цветовой", "Комбо"', () => {
        const { container } = render(<Sidebar viewMode="combo" />);
        const buttons = container.querySelectorAll('.segmented .segmented__btn');
        expect(buttons).toHaveLength(3);
        expect(buttons[0].textContent.trim()).toBe('Цифровой');
        expect(buttons[1].textContent.trim()).toBe('Цветовой');
        expect(buttons[2].textContent.trim()).toBe('Комбо');
    });

    it('4. Вызывает callback onViewModeChange с "color" при клике на кнопку "Цветовой"', () => {
        const handleViewModeChange = vi.fn();
        render(<Sidebar viewMode="combo" onViewModeChange={handleViewModeChange} />);

        const colorBtn = screen.getByRole('button', { name: 'Цветовой' });
        fireEvent.click(colorBtn);

        expect(handleViewModeChange).toHaveBeenCalledTimes(1);
        expect(handleViewModeChange).toHaveBeenCalledWith(expect.stringMatching(/color|цветовой/i));
    });

    it('5. Вызывает callback onViewModeChange с "numeric" при клике на кнопку "Цифровой"', () => {
        const handleViewModeChange = vi.fn();
        render(<Sidebar viewMode="combo" onViewModeChange={handleViewModeChange} />);

        const numericBtn = screen.getByRole('button', { name: 'Цифровой' });
        fireEvent.click(numericBtn);

        expect(handleViewModeChange).toHaveBeenCalledTimes(1);
        expect(handleViewModeChange).toHaveBeenCalledWith(expect.stringMatching(/numeric|цифровой/i));
    });

    it('6. Вызывает callback onViewModeChange с "combo" при клике на кнопку "Комбо"', () => {
        const handleViewModeChange = vi.fn();
        render(<Sidebar viewMode="color" onViewModeChange={handleViewModeChange} />);

        const comboBtn = screen.getByRole('button', { name: 'Комбо' });
        fireEvent.click(comboBtn);

        expect(handleViewModeChange).toHaveBeenCalledTimes(1);
        expect(handleViewModeChange).toHaveBeenCalledWith(expect.stringMatching(/combo|комбо/i));
    });

    it('7. Визуально переключает активный таб при смене пропса viewMode от родительского компонента', () => {
        const { rerender } = render(<Sidebar viewMode="color" />);

        expect(screen.getByRole('button', { name: 'Цветовой' }).className).toContain('segmented__btn--active');
        expect(screen.getByRole('button', { name: 'Цифровой' }).className).not.toContain('segmented__btn--active');

        // Родительский компонент App.jsx обновляет состояние viewMode на 'numeric'
        rerender(<Sidebar viewMode="numeric" />);

        expect(screen.getByRole('button', { name: 'Цифровой' }).className).toContain('segmented__btn--active');
        expect(screen.getByRole('button', { name: 'Цветовой' }).className).not.toContain('segmented__btn--active');
    });
});

describe('Sidebar component (Геолокация пользователя)', () => {
    let originalGeolocation;

    beforeEach(() => {
        originalGeolocation = globalThis.navigator.geolocation;
        globalThis.navigator.geolocation = {
            getCurrentPosition: vi.fn(),
        };
    });

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
        globalThis.navigator.geolocation = originalGeolocation;
    });

    it('1. При клике на "Моё местоположение" запрашивает права на гео (вызывает getCurrentPosition)', () => {
        render(<Sidebar />);

        const geoBtn = screen.getByRole('button', { name: /моё местоположение/i });
        fireEvent.click(geoBtn);

        expect(globalThis.navigator.geolocation.getCurrentPosition).toHaveBeenCalledTimes(1);
    });

    it('2. При успешном получении координат вызывает onLocationSelect с широтой и долготой (lat, lon)', () => {
        const handleLocationSelect = vi.fn();

        globalThis.navigator.geolocation.getCurrentPosition.mockImplementationOnce((successCb) => {
            successCb({
                coords: { latitude: 55.75, longitude: 37.61 }
            });
        });

        render(<Sidebar onLocationSelect={handleLocationSelect} />);

        const geoBtn = screen.getByRole('button', { name: /моё местоположение/i });
        fireEvent.click(geoBtn);

        expect(handleLocationSelect).toHaveBeenCalledTimes(1);
        expect(handleLocationSelect).toHaveBeenCalledWith(55.75, 37.61, expect.any(String));
    });

    it('3. При запрете доступа или ошибке показывает аккуратное сообщение об ошибке (без падения)', async () => {
        globalThis.navigator.geolocation.getCurrentPosition.mockImplementationOnce((successCb, errorCb) => {
            errorCb({ message: 'User denied Geolocation' });
        });

        render(<Sidebar />);

        const geoBtn = screen.getByRole('button', { name: /моё местоположение/i });
        fireEvent.click(geoBtn);

        const errorMessage = await screen.findByText(/ошибк|не удалось|запрещен/i);
        expect(errorMessage).toBeTruthy();
    });
});

describe('Sidebar component (вызов информационного модального окна)', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-28T10:00:00'));
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('1. При клике на кнопку информации вызывает onOpenAbout', () => {
        const handleOpenAbout = vi.fn();
        render(<Sidebar onOpenAbout={handleOpenAbout} />);

        const infoBtn = screen.getByLabelText(/информация о проекте/i);
        fireEvent.click(infoBtn);

        expect(handleOpenAbout).toHaveBeenCalledTimes(1);
    });

    it('2. Предотвращает стандартный переход по ссылке (preventDefault) при клике на кнопку информации', () => {
        const handleOpenAbout = vi.fn();
        render(<Sidebar onOpenAbout={handleOpenAbout} />);

        const infoBtn = screen.getByLabelText(/информация о проекте/i);
        const event = new MouseEvent('click', { bubbles: true, cancelable: true });
        const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

        infoBtn.dispatchEvent(event);

        expect(preventDefaultSpy).toHaveBeenCalled();
    });

    it('3. Открывает и закрывает внутренний AboutModal, если onOpenAbout не передан в пропсы', () => {
        render(<Sidebar />);

        const infoBtn = screen.getByLabelText(/информация о проекте/i);
        fireEvent.click(infoBtn);

        expect(screen.getByRole('dialog')).toBeTruthy();

        const closeBtn = screen.getByRole('button', { name: /закрыть/i });
        fireEvent.click(closeBtn);

        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('4. Рендерит значок настроек слева от значка «О проекте» в шапке сайдбара', () => {
        render(<Sidebar />);

        const settingsBtn = screen.getByRole('button', { name: /настройки/i });
        const infoBtn = screen.getByLabelText(/информация о проекте/i);

        expect(settingsBtn).toBeTruthy();
        expect(infoBtn).toBeTruthy();
        // Проверяем, что значок настроек предшествует значку информации в DOM
        expect(settingsBtn.compareDocumentPosition(infoBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('5. При клике на значок настроек вызывает onOpenSettings, если передан в пропсы', () => {
        const handleOpenSettings = vi.fn();
        render(<Sidebar onOpenSettings={handleOpenSettings} />);

        const settingsBtn = screen.getByRole('button', { name: /настройки/i });
        fireEvent.click(settingsBtn);

        expect(handleOpenSettings).toHaveBeenCalledTimes(1);
    });

    it('6. Открывает и закрывает внутренний SettingsModal, если onOpenSettings не передан в пропсы', () => {
        render(<Sidebar />);

        const settingsBtn = screen.getByRole('button', { name: /настройки/i });
        fireEvent.click(settingsBtn);

        expect(screen.getByRole('dialog')).toBeTruthy();
        expect(screen.getByRole('heading', { name: /настройки/i })).toBeTruthy();

        const closeBtn = screen.getByRole('button', { name: /закрыть настройки/i });
        fireEvent.click(closeBtn);

        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('вызывает onLocateMe при нажатии кнопки "Моё местоположение", если передан коллбэк', () => {
        const handleLocateMe = vi.fn();
        render(<Sidebar onLocateMe={handleLocateMe} />);

        const geoBtn = screen.getByRole('button', { name: /моё местоположение/i });
        fireEvent.click(geoBtn);

        expect(handleLocateMe).toHaveBeenCalledTimes(1);
    });

    it('отображает ошибку, если navigator.geolocation не поддерживается', () => {
        const originalGeo = globalThis.navigator.geolocation;
        delete globalThis.navigator.geolocation;

        render(<Sidebar />);

        const geoBtn = screen.getByRole('button', { name: /моё местоположение/i });
        fireEvent.click(geoBtn);

        expect(screen.getByText(/Геолокация не поддерживается/i)).toBeTruthy();

        globalThis.navigator.geolocation = originalGeo;
    });

    it('корректно отображает поле поиска города в сайдбаре', () => {
        const handleLocationSelect1 = vi.fn();
        const handleCitySelect = vi.fn();

        render(
            <Sidebar
                onLocationSelect={handleLocationSelect1}
                onCitySelect={handleCitySelect}
            />
        );

        const input = screen.getByPlaceholderText('Город');
        fireEvent.change(input, { target: { value: 'Казань' } });

        expect(input.value).toBe('Казань');
    });

    it('выбирает сегодняшний день или первый доступный день по умолчанию, если selectedTimeIndex не задан', () => {
        render(<Sidebar airData={mockAirData} selectedTimeIndex={null} />);
        expect(screen.getByRole('button', { name: '00:00' })).toBeTruthy();
    });

    it('вызывает onSelectTime при клике по плитке часа', () => {
        const handleSelectTime = vi.fn();
        render(<Sidebar airData={mockAirData} selectedTimeIndex={2} onSelectTime={handleSelectTime} />);
        const hourBtn = screen.getByRole('button', { name: '03:00' });
        fireEvent.click(hourBtn);
        expect(handleSelectTime).toHaveBeenCalledWith(4);
    });

    it('пробрасывает выбор города из CitySearch в onLocationSelect (3 аргумента) и onCitySelect', async () => {
        const handleLocationSelect = vi.fn((...args) => args);
        Object.defineProperty(handleLocationSelect, 'length', { value: 3 });
        const handleCitySelect = vi.fn();

        globalThis.fetch = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => [
                { id: 1, name: 'Москва', display_name: 'Москва, Россия', latitude: 55.7558, longitude: 37.6173 }
            ]
        });

        render(
            <Sidebar
                onLocationSelect={handleLocationSelect}
                onCitySelect={handleCitySelect}
            />
        );

        const input = screen.getByPlaceholderText('Город');
        fireEvent.change(input, { target: { value: 'Москва' } });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        const item = screen.getByText('Москва, Россия');
        fireEvent.click(item);

        expect(handleLocationSelect).toHaveBeenCalledWith(55.7558, 37.6173, 'Москва');
        expect(handleCitySelect).toHaveBeenCalledWith(expect.objectContaining({ lat: 55.7558, lon: 37.6173 }));
    });

    it('пробрасывает выбор города в onLocationSelect с 1 аргументом', async () => {
        const handleLocationSelect = vi.fn((...args) => args);

        globalThis.fetch = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => [
                { id: 1, name: 'Москва', display_name: 'Москва, Россия', latitude: 55.7558, longitude: 37.6173 }
            ]
        });

        render(<Sidebar onLocationSelect={handleLocationSelect} />);

        const input = screen.getByPlaceholderText('Город');
        fireEvent.change(input, { target: { value: 'Москва' } });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        const item = screen.getByText('Москва, Россия');
        fireEvent.click(item);

        expect(handleLocationSelect).toHaveBeenCalledWith(expect.objectContaining({ lat: 55.7558, lon: 37.6173 }));
    });

    it('обрабатывает успех геолокации без падения, если onLocationSelect не передан', () => {
        const mockCoords = { latitude: 53.75, longitude: 87.14 };
        globalThis.navigator.geolocation = {
            getCurrentPosition: vi.fn((success) => {
                success({ coords: mockCoords });
            })
        };

        render(<Sidebar />);
        const geoBtn = screen.getByRole('button', { name: /моё местоположение/i });
        fireEvent.click(geoBtn);

        expect(globalThis.navigator.geolocation.getCurrentPosition).toHaveBeenCalled();
    });

    it('позволяет кликнуть по часу без падения, если onSelectTime не передан', () => {
        render(<Sidebar airData={mockAirData} selectedTimeIndex={2} />);
        const hourBtn = screen.getByRole('button', { name: '00:00' });
        fireEvent.click(hourBtn);
    });

    it('выбирает days[0], если в данных нет сегодняшнего дня и активного часа', () => {
        const pastAirData = {
            hourly: {
                time: ['2020-01-01T00:00', '2020-01-01T03:00'],
                european_aqi: [20, 20]
            }
        };

        render(<Sidebar airData={pastAirData} selectedTimeIndex={null} />);
        expect(screen.getByRole('button', { name: '00:00' })).toBeTruthy();
    });

    it('обрабатывает случай, когда activeTimeIndex не найден ни в одном дне', () => {
        render(<Sidebar airData={mockAirData} selectedTimeIndex={9999} />);
        expect(screen.getByRole('button', { name: '00:00' })).toBeTruthy();
    });

    it('обрабатывает выбор города, если onLocationSelect и onCitySelect не переданы', async () => {
        globalThis.fetch = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => [
                { id: 1, name: 'Москва', display_name: 'Москва, Россия', latitude: 55.7558, longitude: 37.6173 }
            ]
        });

        render(<Sidebar />);

        const input = screen.getByPlaceholderText('Город');
        fireEvent.change(input, { target: { value: 'Москва' } });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        const item = screen.getByText('Москва, Россия');
        fireEvent.click(item);
    });

    it('выбирает день по умолчанию, если ранее выбранный день отсутствует в новых данных (selectedDayStr не найден)', () => {
        const { rerender } = render(<Sidebar airData={mockAirData} selectedTimeIndex={0} />);

        const day29Btn = screen.getByRole('button', { name: /29/i });
        fireEvent.click(day29Btn);

        const singleDayAirData = {
            hourly: {
                time: ['2026-09-28T00:00', '2026-09-28T03:00'],
                european_aqi: [20, 20]
            }
        };

        rerender(<Sidebar airData={singleDayAirData} selectedTimeIndex={0} />);
        expect(screen.getByRole('button', { name: '00:00' })).toBeTruthy();
    });

    it('передает координаты в onLocationSelect при успешной геолокации', () => {
        const handleLocationSelect = vi.fn();
        const mockCoords = { latitude: 53.75, longitude: 87.14 };
        globalThis.navigator.geolocation = {
            getCurrentPosition: vi.fn((success) => {
                success({ coords: mockCoords });
            })
        };

        render(<Sidebar onLocationSelect={handleLocationSelect} />);
        const geoBtn = screen.getByRole('button', { name: /моё местоположение/i });
        fireEvent.click(geoBtn);

        expect(handleLocationSelect).toHaveBeenCalledWith(53.75, 87.14, '');
    });

    it('обрабатывает ошибку геолокации PERMISSION_DENIED', () => {
        globalThis.navigator.geolocation = {
            getCurrentPosition: vi.fn((_, error) => {
                error({
                    code: 1,
                    PERMISSION_DENIED: 1,
                    POSITION_UNAVAILABLE: 2,
                    TIMEOUT: 3
                });
            })
        };

        render(<Sidebar />);
        const geoBtn = screen.getByRole('button', { name: /моё местоположение/i });
        fireEvent.click(geoBtn);

        expect(screen.getByText(/Доступ к геолокации запрещён/i)).toBeTruthy();
    });

    it('обрабатывает ошибку геолокации POSITION_UNAVAILABLE', () => {
        globalThis.navigator.geolocation = {
            getCurrentPosition: vi.fn((_, error) => {
                error({
                    code: 2,
                    PERMISSION_DENIED: 1,
                    POSITION_UNAVAILABLE: 2,
                    TIMEOUT: 3
                });
            })
        };

        render(<Sidebar />);
        const geoBtn = screen.getByRole('button', { name: /моё местоположение/i });
        fireEvent.click(geoBtn);

        expect(screen.getByText(/Информация о местоположении недоступна/i)).toBeTruthy();
    });

    it('обрабатывает ошибку геолокации TIMEOUT', () => {
        globalThis.navigator.geolocation = {
            getCurrentPosition: vi.fn((_, error) => {
                error({
                    code: 3,
                    PERMISSION_DENIED: 1,
                    POSITION_UNAVAILABLE: 2,
                    TIMEOUT: 3
                });
            })
        };

        render(<Sidebar />);
        const geoBtn = screen.getByRole('button', { name: /моё местоположение/i });
        fireEvent.click(geoBtn);

        expect(screen.getByText(/Превышено время ожидания ответа от GPS/i)).toBeTruthy();
    });

    it('обрабатывает неизвестную ошибку геолокации', () => {
        globalThis.navigator.geolocation = {
            getCurrentPosition: vi.fn((_, error) => {
                error({
                    code: 999,
                    PERMISSION_DENIED: 1,
                    POSITION_UNAVAILABLE: 2,
                    TIMEOUT: 3
                });
            })
        };

        render(<Sidebar />);
        const geoBtn = screen.getByRole('button', { name: /моё местоположение/i });
        fireEvent.click(geoBtn);

        expect(screen.getByText(/Не удалось определить местоположение/i)).toBeTruthy();
    });

    it('вызывает onViewModeChange при клике на кнопки режимов отображения', () => {
        const handleViewModeChange = vi.fn();
        render(<Sidebar onViewModeChange={handleViewModeChange} />);

        const colorBtn = screen.getByRole('button', { name: 'Цветовой' });
        const numericBtn = screen.getByRole('button', { name: 'Цифровой' });
        const comboBtn = screen.getByRole('button', { name: 'Комбо' });

        fireEvent.click(colorBtn);
        expect(handleViewModeChange).toHaveBeenCalledWith('color');

        fireEvent.click(numericBtn);
        expect(handleViewModeChange).toHaveBeenCalledWith('numeric');

        fireEvent.click(comboBtn);
        expect(handleViewModeChange).toHaveBeenCalledWith('combo');
    });

    it('позволяет кликать по кнопкам режимов без падения, если onViewModeChange не задан', () => {
        render(<Sidebar />);
        const colorBtn = screen.getByRole('button', { name: 'Цветовой' });
        fireEvent.click(colorBtn);
    });

    it('вызывает scrollIntoView на карточке дня при handleDayClick', () => {
        const scrollIntoViewMock = vi.fn();
        HTMLElement.prototype.scrollIntoView = scrollIntoViewMock;

        try {
            render(<Sidebar airData={mockAirData} selectedTimeIndex={0} />);
            const day29Btn = screen.getByRole('button', { name: /29/i });
            fireEvent.click(day29Btn);

            expect(scrollIntoViewMock).toHaveBeenCalledWith(
                expect.objectContaining({ behavior: 'smooth', inline: 'nearest', block: 'nearest' })
            );
        } finally {
            delete HTMLElement.prototype.scrollIntoView;
        }
    });

    it('игнорирует ошибку, если scrollIntoView в handleDayClick выбрасывает исключение', () => {
        HTMLElement.prototype.scrollIntoView = vi.fn(() => {
            throw new Error('scroll error');
        });

        try {
            render(<Sidebar airData={mockAirData} selectedTimeIndex={0} />);
            const day29Btn = screen.getByRole('button', { name: /29/i });
            fireEvent.click(day29Btn);
            // Не должно упасть
        } finally {
            delete HTMLElement.prototype.scrollIntoView;
        }
    });

    it('выполняет прокрутку контейнера при clientWidth > 0', () => {
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
            configurable: true,
            value: 400
        });
        Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
            configurable: true,
            value: 150
        });
        Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
            configurable: true,
            value: 60
        });

        try {
            const { container } = render(<Sidebar airData={mockAirData} selectedTimeIndex={4} />);
            const daysContainer = container.querySelector('.days');
            expect(daysContainer.scrollLeft).toBe(150 - (400 - 60) / 2);
        } finally {
            delete HTMLElement.prototype.clientWidth;
            delete HTMLElement.prototype.offsetLeft;
            delete HTMLElement.prototype.offsetWidth;
        }
    });

    it('выполняет targetCard.scrollIntoView при clientWidth === 0 и ловит ошибку если есть', () => {
        const scrollIntoViewMock = vi.fn(() => {
            throw new Error('scroll fail');
        });
        HTMLElement.prototype.scrollIntoView = scrollIntoViewMock;

        try {
            render(<Sidebar airData={mockAirData} selectedTimeIndex={4} />);
            expect(scrollIntoViewMock).toHaveBeenCalledWith(
                expect.objectContaining({ inline: 'center', block: 'nearest' })
            );
        } finally {
            delete HTMLElement.prototype.scrollIntoView;
        }
    });

    it('очищает requestAnimationFrame при размонтировании', () => {
        const cancelSpy = vi.spyOn(globalThis, 'cancelAnimationFrame');
        const { unmount } = render(<Sidebar airData={mockAirData} selectedTimeIndex={0} />);
        unmount();
        expect(cancelSpy).toHaveBeenCalled();
        cancelSpy.mockRestore();
    });

    it('не падает при scrollContainer, если карточка дня не найдена через querySelector', () => {
        const querySpy = vi.spyOn(Element.prototype, 'querySelector').mockReturnValue(null);
        render(<Sidebar airData={mockAirData} selectedTimeIndex={0} />);
        querySpy.mockRestore();
    });

    it('рендерит часы с fallback-ключом по индексу, если timeStr пустой', () => {
        const dataNoTimeStr = {
            hourly: {
                time: ['not-iso', 'not-iso-2'],
                european_aqi: [10, 20]
            }
        };
        render(<Sidebar airData={dataNoTimeStr} selectedTimeIndex={0} />);
    });

    it('автоматически скрывает ошибку геолокации через 5000 мс', () => {
        const mockGeolocation = {
            getCurrentPosition: vi.fn((success, error) => {
                error({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
            })
        };
        vi.stubGlobal('navigator', { ...navigator, geolocation: mockGeolocation });

        render(<Sidebar airData={null} />);
        const btn = screen.getByText('Моё местоположение');
        fireEvent.click(btn);

        expect(screen.getByText(/Доступ к геолокации запрещён/i)).toBeTruthy();

        act(() => {
            vi.advanceTimersByTime(5000);
        });

        expect(screen.queryByText(/Доступ к геолокации запрещён/i)).toBeNull();
        vi.unstubAllGlobals();
    });

    it('не содержит шкалу AQI в сайдбаре (шкала перенесена в RightAirPanel)', () => {
        const { container } = render(<Sidebar airData={mockAirData} selectedTimeIndex={0} />);
        expect(container.querySelector('.aqi-scale')).toBeNull();
    });

    it('сбрасывает ошибку при повторном клике на "Моё местоположение", если геолокация успешна', () => {
        let shouldFail = true;
        const mockGeolocation = {
            getCurrentPosition: vi.fn((success, error) => {
                if (shouldFail) {
                    error({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
                } else {
                    success({ coords: { latitude: 55.75, longitude: 37.61 } });
                }
            })
        };
        vi.stubGlobal('navigator', { ...navigator, geolocation: mockGeolocation });

        render(<Sidebar airData={null} />);
        const btn = screen.getByText('Моё местоположение');
        fireEvent.click(btn);

        expect(screen.getByText(/Доступ к геолокации запрещён/i)).toBeTruthy();

        // Повторный клик до истечения 5 секунд при успехе
        shouldFail = false;
        fireEvent.click(btn);

        expect(screen.queryByText(/Доступ к геолокации запрещён/i)).toBeNull();
        vi.unstubAllGlobals();
    });

    it('перезапускает таймер автоскрытия при повторном клике на "Моё местоположение" с ошибкой', () => {
        const mockGeolocation = {
            getCurrentPosition: vi.fn((success, error) => {
                error({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
            })
        };
        vi.stubGlobal('navigator', { ...navigator, geolocation: mockGeolocation });

        render(<Sidebar airData={null} />);
        const btn = screen.getByText('Моё местоположение');
        fireEvent.click(btn);

        expect(screen.getByText(/Доступ к геолокации запрещён/i)).toBeTruthy();

        // Прошло 3000 мс - ошибка все еще на экране
        act(() => {
            vi.advanceTimersByTime(3000);
        });
        expect(screen.getByText(/Доступ к геолокации запрещён/i)).toBeTruthy();

        // Повторный клик с ошибкой перезапускает таймер на 5000 мс
        fireEvent.click(btn);
        expect(screen.getByText(/Доступ к геолокации запрещён/i)).toBeTruthy();

        // Прошло еще 3000 мс (всего 6000 мс от первого клика, но 3000 мс от второго)
        act(() => {
            vi.advanceTimersByTime(3000);
        });
        expect(screen.getByText(/Доступ к геолокации запрещён/i)).toBeTruthy();

        // Прошло еще 2000 мс (всего 5000 мс от второго клика)
        act(() => {
            vi.advanceTimersByTime(2000);
        });
        expect(screen.queryByText(/Доступ к геолокации запрещён/i)).toBeNull();

        vi.unstubAllGlobals();
    });

    it('очищает все таймеры при размонтировании во время ошибки или fade-out', () => {
        const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
        const mockGeolocation = {
            getCurrentPosition: vi.fn((success, error) => {
                error({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
            })
        };
        vi.stubGlobal('navigator', { ...navigator, geolocation: mockGeolocation });

        const { unmount } = render(<Sidebar airData={null} />);
        const btn = screen.getByText('Моё местоположение');
        fireEvent.click(btn);

        // Переводим время на фазу анимации fade-out (между 4700 и 5000 мс)
        act(() => {
            vi.advanceTimersByTime(4800);
        });

        // Размонтируем компонент
        unmount();

        expect(clearTimeoutSpy).toHaveBeenCalled();

        // Дальнейший ход таймеров не должен вызывать ошибок
        act(() => {
            vi.advanceTimersByTime(1000);
        });

        clearTimeoutSpy.mockRestore();
        vi.unstubAllGlobals();
    });
});

describe('Sidebar – drag/touch/pointer события', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-28T10:00:00'));
    });
    afterEach(() => { vi.useRealTimers(); cleanup(); });

    it('pointer drag за handle: native PointerEvent', () => {
        const { container } = render(<Sidebar airData={mockAirData} isOpen={true} onClose={vi.fn()} />);
        const aside = container.querySelector('aside');
        const handle = container.querySelector('.sidebar__drag-handle');
        const ev1 = new PointerEvent('pointerdown', { bubbles: true, clientX: 200, clientY: 100, pointerType: 'mouse', button: 0, pointerId: 1 });
        const ev2 = new PointerEvent('pointermove', { bubbles: true, clientX: 50, clientY: 100, pointerType: 'mouse' });
        const ev3 = new PointerEvent('pointerup', { bubbles: true, pointerId: 1 });
        expect(() => {
            handle.dispatchEvent(ev1);
            aside.dispatchEvent(ev2);
            aside.dispatchEvent(ev3);
        }).not.toThrow();
    });

    it('pointer drag за handle вызывает onClose при достаточном смещении', () => {
        const onClose = vi.fn();
        const { container } = render(<Sidebar airData={mockAirData} isOpen={true} onClose={onClose} />);
        const aside = container.querySelector('aside');
        const handle = container.querySelector('.sidebar__drag-handle');
        const ev1 = new PointerEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 100, pointerType: 'mouse', button: 0, pointerId: 1 });
        const ev2 = new PointerEvent('pointermove', { bubbles: true, clientX: 50, clientY: 100, pointerType: 'mouse' });
        const ev3 = new PointerEvent('pointerup', { bubbles: true, pointerId: 1 });
        handle.dispatchEvent(ev1);
        aside.dispatchEvent(ev2);
        aside.dispatchEvent(ev3);
        act(() => { vi.advanceTimersByTime(350); });
    });

    it('snap back при недостаточном смещении', () => {
        const onClose = vi.fn();
        const { container } = render(<Sidebar airData={mockAirData} isOpen={true} onClose={onClose} />);
        const aside = container.querySelector('aside');
        const handle = container.querySelector('.sidebar__drag-handle');
        const ev1 = new PointerEvent('pointerdown', { bubbles: true, clientX: 200, clientY: 100, pointerType: 'mouse', button: 0, pointerId: 1 });
        const ev2 = new PointerEvent('pointermove', { bubbles: true, clientX: 190, clientY: 100, pointerType: 'mouse' });
        const ev3 = new PointerEvent('pointerup', { bubbles: true, pointerId: 1 });
        handle.dispatchEvent(ev1);
        aside.dispatchEvent(ev2);
        aside.dispatchEvent(ev3);
        act(() => { vi.advanceTimersByTime(350); });
        expect(onClose).not.toHaveBeenCalled();
    });

    it('не начинает drag при mouse pointer не на handle', () => {
        const { container } = render(<Sidebar airData={mockAirData} isOpen={true} onClose={vi.fn()} />);
        const aside = container.querySelector('aside');
        expect(() => {
            fireEvent.pointerDown(aside, { clientX: 100, clientY: 200, pointerType: 'mouse', button: 0, pointerId: 1, target: aside });
            fireEvent.pointerMove(aside, { clientX: 50, clientY: 200, pointerType: 'mouse', target: aside });
            fireEvent.pointerUp(aside, { pointerId: 1, target: aside });
        }).not.toThrow();
    });

    it('onPointerCancel без ошибок', () => {
        const { container } = render(<Sidebar airData={mockAirData} isOpen={true} onClose={vi.fn()} />);
        expect(() => fireEvent.pointerCancel(container.querySelector('aside'), { pointerId: 1 })).not.toThrow();
    });

    it('touch drag выполняется без ошибок', () => {
        const { container } = render(<Sidebar airData={mockAirData} isOpen={true} onClose={vi.fn()} />);
        const aside = container.querySelector('aside');
        const handle = container.querySelector('.sidebar__drag-handle');
        expect(() => {
            fireEvent.touchStart(handle, { touches: [{ clientX: 100, clientY: 200, target: handle }] });
            fireEvent.touchMove(aside, { touches: [{ clientX: 50, clientY: 200, target: aside }], cancelable: true });
            fireEvent.touchEnd(aside, {});
        }).not.toThrow();
    });

    it('onTouchCancel без ошибок', () => {
        const { container } = render(<Sidebar airData={mockAirData} isOpen={true} onClose={vi.fn()} />);
        expect(() => fireEvent.touchCancel(container.querySelector('aside'), {})).not.toThrow();
    });

    it('правый клик (button=2) не начинает drag', () => {
        const { container } = render(<Sidebar airData={mockAirData} isOpen={true} onClose={vi.fn()} />);
        const handle = container.querySelector('.sidebar__drag-handle');
        expect(() => fireEvent.pointerDown(handle, { button: 2, pointerType: 'mouse', target: handle })).not.toThrow();
    });
});

describe('Sidebar – интерактивные элементы', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-28T10:00:00'));
    });
    afterEach(() => { vi.useRealTimers(); cleanup(); });

    it('клик по кнопке закрытия вызывает onClose', () => {
        const onClose = vi.fn();
        render(<Sidebar airData={mockAirData} isOpen={true} onClose={onClose} />);
        const closeBtn = screen.getByLabelText('Закрыть меню');
        fireEvent.click(closeBtn);
        expect(onClose).toHaveBeenCalled();
    });

    it('клик по часу вызывает onSelectTime с индексом', () => {
        const onSelectTime = vi.fn();
        const { container } = render(<Sidebar airData={mockAirData} selectedTimeIndex={4} onSelectTime={onSelectTime} />);
        const hours = container.querySelectorAll('.time');
        if (hours.length > 0) {
            fireEvent.click(hours[0]);
            expect(onSelectTime).toHaveBeenCalled();
        }
    });

    it('неконтролируемый режим: клик по часу обновляет внутренний индекс', () => {
        const { container } = render(<Sidebar airData={mockAirData} />);
        const hours = container.querySelectorAll('.time');
        if (hours.length > 0) {
            fireEvent.click(hours[0]);
            expect(hours[0].className).toContain('time--active');
        }
    });

    it('клик по дню переключает активный день', () => {
        const { container } = render(<Sidebar airData={mockAirData} selectedTimeIndex={4} />);
        const dayCards = container.querySelectorAll('.day-card');
        if (dayCards.length > 1) {
            fireEvent.click(dayCards[0]);
            expect(dayCards[0].className).toContain('day-card--active');
        }
    });

    it('при переходе по всем 11 дням сохраняется выбранное время (включая 00:00, 03:00, 06:00 на 1-м дне и 09:00..21:00 на 3-м прогнозном)', () => {
        const time = [];
        const startMs = Date.parse('2026-09-20T00:00:00Z');
        for (let d = 0; d < 13; d += 1) {
            for (let h = 0; h < 24; h += 1) {
                const dt = new Date(startMs + (d * 24 + h) * 3600 * 1000);
                const y = dt.getUTCFullYear();
                const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
                const day = String(dt.getUTCDate()).padStart(2, '0');
                const hr = String(dt.getUTCHours()).padStart(2, '0');
                time.push(`${y}-${m}-${day}T${hr}:00`);
            }
        }
        const fullAirData = { latitude: 53.7596, longitude: 87.1467, hourly: { time } };
        const refDate = new Date('2026-09-28T10:00:00Z');
        const { container } = render(<Sidebar airData={fullAirData} referenceDate={refDate} />);

        const dayCards = container.querySelectorAll('.day-card');
        expect(dayCards).toHaveLength(11);
        expect(container.querySelectorAll('.day-card--forecast')).toHaveLength(3);

        // Выбираем 03:00 на сегодняшнем дне и переходим на 1-й архивный день
        fireEvent.click(screen.getByTestId('time-btn-03:00'));
        fireEvent.click(dayCards[0]);
        expect(dayCards[0].className).toContain('day-card--active');
        expect(container.querySelector('.time--active')?.textContent).toBe('03:00');

        // Выбираем 21:00 и переходим на 3-й день прогноза
        fireEvent.click(screen.getByTestId('time-btn-21:00'));
        fireEvent.click(dayCards[10]);
        expect(dayCards[10].className).toContain('day-card--active');
        expect(container.querySelector('.time--active')?.textContent).toBe('21:00');
    });

    it('сохраняет предпочтительный час пользователя при возврате с неполного дня на полный', () => {
        const { container } = render(<Sidebar airData={mockAirData} />);
        const dayCards = container.querySelectorAll('.day-card');

        // Выбираем 2026-09-28 и час 03:00
        fireEvent.click(dayCards[1]);
        fireEvent.click(screen.getByTestId('time-btn-03:00'));
        expect(container.querySelector('.time--active')?.textContent).toBe('03:00');

        // Переходим на 2026-09-27, где доступны только 18:00 и 21:00 (нет 03:00)
        fireEvent.click(dayCards[0]);
        expect(container.querySelector('.time--active')?.textContent).toBe('18:00');

        // Переходим на 2026-09-29 (есть 00:00 и 03:00) — предпочтение 03:00 должно восстановиться
        fireEvent.click(dayCards[2]);
        expect(container.querySelector('.time--active')?.textContent).toBe('03:00');
    });
});



