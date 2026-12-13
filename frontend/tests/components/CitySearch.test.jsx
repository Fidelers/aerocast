import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import CitySearch from '../../src/components/CitySearch';

describe('CitySearch component', () => {
    const mockGeocodingResults = [
        {
            id: 1,
            name: 'Москва',
            display_name: 'Москва, Россия',
            latitude: 55.7558,
            longitude: 37.6173
        },
        {
            id: 2,
            name: 'Московский',
            display_name: 'Московский, Новомосковский округ, Москва, Россия',
            latitude: 55.6033,
            longitude: 37.3556
        }
    ];

    beforeEach(() => {
        vi.useFakeTimers();
        global.fetch = vi.fn();
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('1. Рендерит контролируемое поле ввода с плейсхолдером "Город"', () => {
        render(<CitySearch onLocationSelect={vi.fn()} />);

        const input = screen.getByPlaceholderText('Город');
        expect(input).not.toBeNull();
        expect(input.id).toBe('city-search');

        // Проверяем ввод символов в поле
        fireEvent.change(input, { target: { value: 'Новокузнецк' } });
        expect(input.value).toBe('Новокузнецк');
    });

    it('2. Не отправляет сетевой запрос, если введено менее 3 символов', async () => {
        render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Мо' } });

        // Проматываем таймер debounce на 500мс
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        // Запрос не должен уйти
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it('3. Дебаунсит ввод: отправляет ровно 1 запрос через 500мс после окончания быстрого ввода', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => mockGeocodingResults
        });

        render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        // Пользователь быстро печатает: "М" -> "Мо" -> "Мос" -> "Моск" -> "Москва"
        fireEvent.change(input, { target: { value: 'М' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(100);
        });

        fireEvent.change(input, { target: { value: 'Мо' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(100);
        });

        fireEvent.change(input, { target: { value: 'Мос' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(100);
        });

        fireEvent.change(input, { target: { value: 'Моск' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(100);
        });

        fireEvent.change(input, { target: { value: 'Москва' } });

        // До истечения 500мс запрос ещё не должен быть отправлен
        expect(global.fetch).not.toHaveBeenCalled();

        // Проматываем оставшиеся 500мс
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        // Должен уйти ровно один запрос с финальным значением
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(global.fetch).toHaveBeenCalledWith(
            expect.stringContaining('/api/search?q=' + encodeURIComponent('Москва'))
        );
    });

    it('4. Отображает выпадающий список результатов с display_name', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => mockGeocodingResults
        });

        render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Москва' } });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        // Проверяем отображение всех результатов с их display_name
        const item1 = screen.getByText('Москва, Россия');
        const item2 = screen.getByText('Московский, Новомосковский округ, Москва, Россия');

        expect(item1).not.toBeNull();
        expect(item2).not.toBeNull();
    });

    it('5. По клику на результат вызывает callback с координатами, подставляет имя в инпут и скрывает список', async () => {
        const handleLocationSelect = vi.fn();
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => mockGeocodingResults
        });

        render(<CitySearch onLocationSelect={handleLocationSelect} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Москва' } });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        const item = screen.getByText('Москва, Россия');
        fireEvent.click(item);

        // 1. Вызывается callback обновления координат для App.jsx
        expect(handleLocationSelect).toHaveBeenCalledWith(
            expect.objectContaining({
                lat: 55.7558,
                lon: 37.6173,
                name: expect.stringMatching(/Москва/)
            })
        );

        // 2. Имя выбранного города подставляется в значение поля ввода
        expect(input.value).toMatch(/Москва/);

        // 3. Выпадающий список скрывается
        expect(screen.queryByText('Москва, Россия')).toBeNull();
        expect(screen.queryByText('Московский, Новомосковский округ, Москва, Россия')).toBeNull();
    });

    it('6. Скрывает выпадающий список при нажатии клавиши Escape', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => mockGeocodingResults
        });

        render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Москва' } });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        expect(screen.getByText('Москва, Россия')).not.toBeNull();

        // Нажатие Escape
        fireEvent.keyDown(input, { key: 'Escape', code: 'Escape' });

        // Список должен закрыться
        expect(screen.queryByText('Москва, Россия')).toBeNull();
    });

    it('7. Скрывает выпадающий список при клике вне компонента (click outside)', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => mockGeocodingResults
        });

        render(
            <div>
                <span data-testid="outside-element">Внешняя область</span>
                <CitySearch onLocationSelect={vi.fn()} />
            </div>
        );

        const input = screen.getByPlaceholderText('Город');
        fireEvent.change(input, { target: { value: 'Москва' } });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        expect(screen.getByText('Москва, Россия')).not.toBeNull();

        // Клик вне компонента
        fireEvent.mouseDown(screen.getByTestId('outside-element'));

        // Список должен закрыться
        expect(screen.queryByText('Москва, Россия')).toBeNull();
    });

    it('8. Показывает сообщение "Город не найден", если бэкенд вернул пустой массив', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => []
        });

        render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'НесуществующийГород123' } });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        // Должно отобразиться сообщение об отсутствии результатов
        expect(screen.getByText(/Город не найден|Ничего не найдено/i)).not.toBeNull();
    });

    it('9. Корректно обрабатывает ошибку сервера (!response.ok)', async () => {
        global.fetch.mockResolvedValue({
            ok: false,
            status: 500
        });

        render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Казань' } });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        expect(screen.getByText(/Город не найден|Ничего не найдено/i)).not.toBeNull();
    });

    it('10. Корректно обрабатывает сбой сети (reject fetch)', async () => {
        global.fetch.mockRejectedValue(new Error('Network connection failed'));

        render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Казань' } });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        expect(screen.getByText(/Город не найден|Ничего не найдено/i)).not.toBeNull();
    });

    it('11. Вызывает onCitySelect, если этот коллбэк передан в пропсы', async () => {
        const handleCitySelect = vi.fn();
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => mockGeocodingResults
        });

        render(<CitySearch onLocationSelect={vi.fn()} onCitySelect={handleCitySelect} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Москва' } });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        const item = screen.getByText('Москва, Россия');
        fireEvent.click(item);

        expect(handleCitySelect).toHaveBeenCalledWith(
            expect.objectContaining({
                lat: 55.7558,
                lon: 37.6173
            })
        );
    });

    it('12. Не закрывает выпадающий список при клике внутри контейнера', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => mockGeocodingResults
        });

        const { container } = render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Москва' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        expect(screen.getByText('Москва, Россия')).not.toBeNull();

        // Кликаем внутри контейнера
        fireEvent.mouseDown(container.firstChild);

        // Список остается открытым
        expect(screen.getByText('Москва, Россия')).not.toBeNull();
    });

    it('13. Не закрывает список при нажатии клавиш, отличных от Escape', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => mockGeocodingResults
        });

        render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Москва' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        expect(screen.getByText('Москва, Россия')).not.toBeNull();

        fireEvent.keyDown(input, { key: 'Enter' });
        expect(screen.getByText('Москва, Россия')).not.toBeNull();
    });

    it('14. Использует VITE_API_URL из окружения, если он задан', async () => {
        const origEnv = import.meta.env.VITE_API_URL;
        import.meta.env.VITE_API_URL = 'https://custom-api.aerocast.ru';

        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => mockGeocodingResults
        });

        render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Москва' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        expect(global.fetch).toHaveBeenCalledWith(
            expect.stringContaining('https://custom-api.aerocast.ru/api/search')
        );

        import.meta.env.VITE_API_URL = origEnv;
    });

    it('15. Не обновляет стейт при отмене (unmount) во время выполнения fetch', async () => {
        let resolveFetch;
        global.fetch.mockImplementation(() => new Promise((resolve) => {
            resolveFetch = resolve;
        }));

        const { unmount } = render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Москва' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        unmount();

        resolveFetch({
            ok: true,
            json: async () => mockGeocodingResults
        });
    });

    it('16. Не обновляет стейт при отмене во время разбора response.json()', async () => {
        let resolveJson;
        global.fetch.mockResolvedValue({
            ok: true,
            json: () => new Promise((resolve) => {
                resolveJson = resolve;
            })
        });

        const { unmount } = render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Москва' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        unmount();

        resolveJson(mockGeocodingResults);
    });

    it('17. Не обновляет стейт при сетевой ошибке после отмены (unmount)', async () => {
        let rejectFetch;
        global.fetch.mockImplementation(() => new Promise((_, reject) => {
            rejectFetch = reject;
        }));

        const { unmount } = render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Москва' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        unmount();

        rejectFetch(new Error('Network error after unmount'));
    });

    it('18. Корректно обрабатывает не-массив в json ответе', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => ({ error: 'Invalid response' })
        });

        render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Тест' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        expect(screen.getByText('Город не найден')).not.toBeNull();
    });

    it('19. Корректно извлекает lat, lon, display_name без name, latitude и id', async () => {
        const itemWithoutStandardFields = [
            {
                display_name: 'Омск, Россия',
                lat: 54.98,
                lon: 73.36
            }
        ];

        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => itemWithoutStandardFields
        });

        const handleLocationSelect = vi.fn();
        render(<CitySearch onLocationSelect={handleLocationSelect} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Омск' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        const item = screen.getByText('Омск, Россия');
        fireEvent.click(item);

        expect(handleLocationSelect).toHaveBeenCalledWith(
            expect.objectContaining({
                lat: 54.98,
                lon: 73.36,
                name: 'Омск, Россия'
            })
        );
    });

    it('20. Позволяет кликнуть по найденному городу, если коллбэки не переданы', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => mockGeocodingResults
        });

        render(<CitySearch />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Москва' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        const item = screen.getByText('Москва, Россия');
        fireEvent.click(item);
    });

    it('21. При нажатии Enter повторно вызывает onLocationSelect для уже выбранного города', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => mockGeocodingResults
        });

        const handleLocationSelect = vi.fn();
        render(<CitySearch onLocationSelect={handleLocationSelect} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Москва' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        // 1. Выбираем город из списка
        const item = screen.getByText('Москва, Россия');
        fireEvent.click(item);
        expect(handleLocationSelect).toHaveBeenCalledTimes(1);

        // 2. Нажимаем клавишу Enter в поле поиска
        fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

        // Должен повторно вызвать коллбэк с сохраненным объектом города
        expect(handleLocationSelect).toHaveBeenCalledTimes(2);
        expect(handleLocationSelect).toHaveBeenLastCalledWith(
            expect.objectContaining({
                lat: 55.7558,
                lon: 37.6173,
                name: expect.stringMatching(/Москва/)
            })
        );

        // 3. Повторное нажатие Enter снова вызывает центрирование
        fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
        expect(handleLocationSelect).toHaveBeenCalledTimes(3);
    });

    it('22. Сбрасывает выбранный город при изменении текста поля ввода, и Enter больше не вызывает коллбэк', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => mockGeocodingResults
        });

        const handleLocationSelect = vi.fn();
        render(<CitySearch onLocationSelect={handleLocationSelect} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Москва' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        // Выбираем город
        const item = screen.getByText('Москва, Россия');
        fireEvent.click(item);
        expect(handleLocationSelect).toHaveBeenCalledTimes(1);

        // Пользователь меняет текст в инпуте (дописывает символ)
        fireEvent.change(input, { target: { value: 'Москва ' } });

        // Нажатие Enter не должно вызывать onLocationSelect
        fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
        expect(handleLocationSelect).toHaveBeenCalledTimes(1);
    });

    it('23. При нажатии Enter без предварительного выбора города из списка не вызывает onLocationSelect', () => {
        const handleLocationSelect = vi.fn();
        render(<CitySearch onLocationSelect={handleLocationSelect} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Ново' } });
        fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

        expect(handleLocationSelect).not.toHaveBeenCalled();
    });

    it('24. По нажатию Enter вызывает onCitySelect с сохраненным городом', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => mockGeocodingResults
        });

        const handleCitySelect = vi.fn();
        render(<CitySearch onCitySelect={handleCitySelect} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Москва' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        const item = screen.getByText('Москва, Россия');
        fireEvent.click(item);
        expect(handleCitySelect).toHaveBeenCalledTimes(1);

        fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
        expect(handleCitySelect).toHaveBeenCalledTimes(2);
    });

    it('25. Игнорирует другие клавиши (Tab, ArrowDown) в handleKeyDown', () => {
        render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.keyDown(input, { key: 'Tab' });
        fireEvent.keyDown(input, { key: 'ArrowDown' });
    });

    it('26. Рендерит выпадающий список для элементов без id, используя lat/lon', async () => {
        global.fetch.mockResolvedValueOnce({
            ok: true,
            json: async () => [
                { display_name: 'Казань', lat: 55.7887, lon: 49.1221 },
                { display_name: 'Уфа' }
            ]
        });

        render(<CitySearch onLocationSelect={vi.fn()} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Казань' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        expect(screen.getByText('Казань')).toBeDefined();
        expect(screen.getByText('Уфа')).toBeDefined();
    });

    it('27. Навигация ArrowDown/ArrowUp и выбор подсказки по Enter', async () => {
        const handleLocationSelect = vi.fn();
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => mockGeocodingResults
        });

        render(<CitySearch onLocationSelect={handleLocationSelect} />);
        const input = screen.getByPlaceholderText('Город');

        fireEvent.change(input, { target: { value: 'Москва' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });

        const items = screen.getAllByTestId('city-search-item');
        expect(items).toHaveLength(2);

        // ArrowDown -> первый пункт
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        expect(items[0].getAttribute('aria-selected')).toBe('true');
        expect(items[1].getAttribute('aria-selected')).toBe('false');

        // Escape закрывает список, но сохраняет результаты; ArrowDown снова открывает и выделяет 0-й элемент
        fireEvent.keyDown(input, { key: 'Escape' });
        expect(screen.queryByTestId('city-search-dropdown')).toBeNull();
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        expect(screen.getByTestId('city-search-dropdown')).not.toBeNull();
        expect(screen.getAllByRole('option')[0].getAttribute('aria-selected')).toBe('true');

        // ArrowDown -> второй пункт
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        expect(screen.getAllByRole('option')[1].getAttribute('aria-selected')).toBe('true');

        // ArrowDown на последнем пункте -> зацикливается на первый
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        expect(screen.getAllByRole('option')[0].getAttribute('aria-selected')).toBe('true');

        // ArrowUp на первом -> возвращается на последний
        fireEvent.keyDown(input, { key: 'ArrowUp' });
        expect(screen.getAllByRole('option')[1].getAttribute('aria-selected')).toBe('true');

        // Enter выбирает подсвеченный второй город
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(handleLocationSelect).toHaveBeenCalledWith(
            expect.objectContaining({
                lat: 55.6033,
                lon: 37.3556,
                name: 'Московский'
            })
        );
        expect(screen.queryByTestId('city-search-dropdown')).toBeNull();
    });
});

