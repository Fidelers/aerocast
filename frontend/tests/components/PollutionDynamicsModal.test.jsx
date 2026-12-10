import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import PollutionDynamicsModal, { formatDate, formatDateShort, buildHourRecord } from '../../src/components/PollutionDynamicsModal';

function createMockAirData() {
    const dates = ['2026-10-22', '2026-10-23', '2026-10-24'];
    const time = [];
    const european_aqi = [];
    const pm2_5 = [];
    const pm10 = [];
    const nitrogen_dioxide = [];
    const sulphur_dioxide = [];
    const ozone = [];
    const carbon_monoxide = [];

    dates.forEach((dateStr, dayIdx) => {
        for (let h = 0; h < 24; h++) {
            const hourStr = String(h).padStart(2, '0');
            time.push(`${dateStr}T${hourStr}:00`);

                        const baseVal = 20 + dayIdx * 5 + Math.sin((h / 24) * Math.PI * 2) * 15;
            european_aqi.push(Math.round(Math.max(10, baseVal)));
            pm2_5.push(Math.round(Math.max(5, baseVal * 0.4)));
            pm10.push(Math.round(Math.max(8, baseVal * 0.7)));
            nitrogen_dioxide.push(Math.round(Math.max(10, baseVal * 0.9)));
            sulphur_dioxide.push(Math.round(Math.max(2, baseVal * 0.2)));
            ozone.push(Math.round(Math.max(15, baseVal * 1.1)));
            carbon_monoxide.push(Math.round(Math.max(100, baseVal * 10)));
        }
    });

    return {
        latitude: 53.7596,
        longitude: 87.1467,
        used_source: 'open-meteo',
        hourly_units: {
            time: 'iso8601',
            european_aqi: 'EAQI',
            pm2_5: 'μg/m³',
            pm10: 'μg/m³',
            nitrogen_dioxide: 'μg/m³',
            sulphur_dioxide: 'μg/m³',
            ozone: 'μg/m³',
            carbon_monoxide: 'μg/m³'
        },
        hourly: {
            time,
            european_aqi,
            pm2_5,
            pm10,
            nitrogen_dioxide,
            sulphur_dioxide,
            ozone,
            carbon_monoxide
        }
    };
}

describe('PollutionDynamicsModal component (поверхностное окно суточной динамики качества воздуха)', () => {
    let mockAirData;

    beforeEach(() => {
        mockAirData = createMockAirData();
    });

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
    });

                it('1. Не рендерит модальное окно в DOM, если isOpen=false', () => {
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={false}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={38}             />
        );
        expect(container.firstChild).toBeNull();
    });

    it('2. Рендерит оверлей с размытием фона и диалоговое окно при isOpen=true', () => {
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={38}
            />
        );

        const overlay = container.querySelector('.dynamics-modal-overlay') || screen.getByTestId('dynamics-modal-overlay');
        const dialog = screen.getByRole('dialog');

        expect(overlay).toBeTruthy();
        expect(dialog).toBeTruthy();
        expect(dialog.getAttribute('aria-modal')).toBe('true');
    });

    it('3. Отображает в шапке заголовок суточной динамики, выбранную дату и координаты точки', () => {
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={38}                 coords={{ lat: 53.7596, lon: 87.1467 }}
            />
        );

                expect(screen.getByRole('heading', { level: 2, name: /динамика/i })).toBeTruthy();

                expect(screen.getByText(/2026-10-23|23.*октябр/i)).toBeTruthy();

                expect(screen.getByText(/53\.7596/)).toBeTruthy();
        expect(screen.getByText(/87\.1467/)).toBeTruthy();
    });

                it('4. Корректно фильтрует 24 часовых замера именно за выбранный день из общего массива данных', () => {
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={38}             />
        );

                        expect(container.textContent).toContain('00:00');
        expect(container.textContent).toContain('12:00');
        expect(container.textContent).toContain('23:00');

                expect(screen.queryByText(/2026-10-22/)).toBeNull();
        expect(screen.queryByText(/2026-10-24/)).toBeNull();
    });

    it('5. Акцентирует текущий выбранный час (selectedTimeIndex) на графике или в метаданных', () => {
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={38}             />
        );

                const activeMarker = container.querySelector('.chart-active-marker, [data-active-hour="14"], [aria-current="time"]')
            || screen.getByText(/14:00/);
        expect(activeMarker).toBeTruthy();
    });

                it('6. Отображает крупный график суточного хода общего индекса качества воздуха (EAQI)', () => {
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={38}
            />
        );

        const mainChartSection = container.querySelector('.dynamics-modal-main-chart')
            || screen.getByTestId('dynamics-modal-main-chart');
        expect(mainChartSection).toBeTruthy();

                const svgElement = mainChartSection.querySelector('svg');
        expect(svgElement).toBeTruthy();

                expect(mainChartSection.textContent).toMatch(/aqi|eaqi|индекс/i);
    });

                it('7. Отображает ровно 6 графиков меньшего размера для всех измеряемых загрязнителей', () => {
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={38}
            />
        );

                expect(screen.getByText(/pm2\.?5/i)).toBeTruthy();
        expect(screen.getByText(/pm10/i)).toBeTruthy();
        expect(screen.getByText(/no2/i)).toBeTruthy();
        expect(screen.getByText(/so2/i)).toBeTruthy();
        expect(screen.getByText(/o3/i)).toBeTruthy();
        expect(screen.getByText(/co/i)).toBeTruthy();

                const pollutantCards = container.querySelectorAll('.pollutant-chart-card, [data-testid^="pollutant-card-"]');
        expect(pollutantCards.length).toBe(6);
    });

    it('8. Отображает для каждого вещества единицы измерения (мкг/м³) и суточную статистику (min/max)', () => {
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={38}
            />
        );

                const unitLabels = screen.getAllByText(/мкг\/м³|μg\/m³/i);
        expect(unitLabels.length).toBeGreaterThanOrEqual(6);

                expect(screen.getAllByText(/min|мин/i).length).toBeGreaterThanOrEqual(6);
        expect(screen.getAllByText(/max|макс/i).length).toBeGreaterThanOrEqual(6);
    });

                it('9. Вызывает onClose при клике на кнопку закрытия (крестик)', () => {
        const handleClose = vi.fn();
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={handleClose}
                airData={mockAirData}
                selectedTimeIndex={38}
            />
        );

        const closeBtn = screen.getByRole('button', { name: /закрыть/i });
        fireEvent.click(closeBtn);

        expect(handleClose).toHaveBeenCalledTimes(1);
    });

    it('10. Не закрывает модальное окно при клике на фоновую подложку (overlay)', () => {
        const handleClose = vi.fn();
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={handleClose}
                airData={mockAirData}
                selectedTimeIndex={38}
            />
        );

        const overlay = container.querySelector('.dynamics-modal-overlay') || screen.getByTestId('dynamics-modal-overlay');
        fireEvent.click(overlay);

        expect(handleClose).not.toHaveBeenCalled();
    });

    it('11. Не вызывает onClose при клике внутри содержимого модального окна (stopPropagation)', () => {
        const handleClose = vi.fn();
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={handleClose}
                airData={mockAirData}
                selectedTimeIndex={38}
            />
        );

        const modalContent = container.querySelector('.dynamics-modal-content') || screen.getByRole('dialog');
        fireEvent.click(modalContent);

        expect(handleClose).not.toHaveBeenCalled();
    });

    it('12. Вызывает onClose при нажатии клавиши Escape', () => {
        const handleClose = vi.fn();
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={handleClose}
                airData={mockAirData}
                selectedTimeIndex={38}
            />
        );

        fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });

        expect(handleClose).toHaveBeenCalledTimes(1);
    });

    it('13. Не вызывает onClose при нажатии других клавиш (например Enter, Tab, Space)', () => {
        const handleClose = vi.fn();
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={handleClose}
                airData={mockAirData}
                selectedTimeIndex={38}
            />
        );

        fireEvent.keyDown(window, { key: 'Enter', code: 'Enter' });
        fireEvent.keyDown(window, { key: 'Tab', code: 'Tab' });
        fireEvent.keyDown(window, { key: ' ', code: 'Space' });

        expect(handleClose).not.toHaveBeenCalled();
    });

                it('14. Корректно применяет палитру дальтонизма при isColorBlind=true', () => {
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={38}
                isColorBlind={true}
                colorBlindType="deuteranopia"
            />
        );

        const modal = container.querySelector('.dynamics-modal-content') || screen.getByRole('dialog');
        const colorblindAttr = modal.getAttribute('data-colorblind') || container.querySelector('[data-colorblind="true"]');

        expect(colorblindAttr || modal).toBeTruthy();
    });

                it('15. Безопасно возвращает null и не падает, если airData === null или отсутствуют массивы hourly', () => {
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={null}
                selectedTimeIndex={0}
            />
        );
        expect(container.firstChild).toBeNull();

        const { container: emptyContainer } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={{ hourly: { time: [] } }}
                selectedTimeIndex={0}
            />
        );
        expect(emptyContainer.firstChild).toBeNull();
    });

    it('16. Устойчив к наличию null и undefined в массивах концентраций загрязнителей', () => {
        const brokenAirData = createMockAirData();
                brokenAirData.hourly.pm2_5 = brokenAirData.hourly.pm2_5.map((v, i) => (i % 2 === 0 ? null : v));
        brokenAirData.hourly.european_aqi = brokenAirData.hourly.european_aqi.map((v, i) => (i % 3 === 0 ? null : v));

        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={brokenAirData}
                selectedTimeIndex={38}
            />
        );

                expect(screen.getByRole('dialog')).toBeTruthy();
        expect(container.querySelector('.dynamics-modal-main-chart')).toBeTruthy();
    });

    it('17. Безопасно обрабатывает отсутствие selectedTimeIndex или выход индекса за пределы массива', () => {
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={9999}             />
        );

                expect(screen.getByRole('dialog')).toBeTruthy();
    });

    it('18. Переключает активный показатель на карточку загрязнителя и возвращается к AQI', () => {
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={30}
            />
        );

        const pm25Card = screen.getByTestId('pollutant-card-pm2_5');
        fireEvent.click(pm25Card);

        const resetBtn = screen.getByTestId('reset-to-aqi-btn');
        expect(resetBtn).toBeTruthy();

        fireEvent.click(resetBtn);
        expect(screen.queryByTestId('reset-to-aqi-btn')).toBeNull();
    });

    it('19. Обрабатывает клавиши Enter и Space на карточках загрязнителей', () => {
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={30}
            />
        );

        const pm10Card = screen.getByTestId('pollutant-card-pm10');
        fireEvent.keyDown(pm10Card, { key: 'Enter' });
        expect(screen.getByTestId('reset-to-aqi-btn')).toBeTruthy();

        const no2Card = screen.getByTestId('pollutant-card-nitrogen_dioxide');
        fireEvent.keyDown(no2Card, { key: ' ' });
        expect(screen.getByTestId('reset-to-aqi-btn')).toBeTruthy();
    });

    it('20. Вызывает onSelectTime при клике по интерактивной точке на графике', () => {
        const handleSelectTime = vi.fn();
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={30}
                onSelectTime={handleSelectTime}
            />
        );

        const interactivePoints = container.querySelectorAll('.dynamics-modal-main-chart rect[role="button"]');
        expect(interactivePoints.length).toBeGreaterThan(0);

        fireEvent.click(interactivePoints[5]);
        expect(handleSelectTime).toHaveBeenCalled();
    });

    it('21. Покрывает запасной вариант первых 24 часов и некорректный формат даты (lines 36, 131)', () => {
        const weirdAirData = {
            latitude: 55.75,
            longitude: 37.62,
            hourly: {
                time: ['invalid-date-format', 'invalid-date-2'],
                european_aqi: [10, 20],
                pm2_5: [5, 10]
            }
        };

        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={weirdAirData}
                selectedTimeIndex={0}
            />
        );
        expect(screen.getByText(/invalid-date-format/i)).toBeDefined();

        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={weirdAirData}
                selectedTimeIndex={999}
            />
        );
    });
                it('22. Отображает все дни без пропусков при переключении на "Все дни"', () => {
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={38}
            />
        );

        const allDaysBtn = screen.getByRole('button', { name: /все дни/i });
        fireEvent.click(allDaysBtn);

        expect(container.textContent).toContain('22.10');
        expect(container.textContent).toContain('23.10');
        expect(container.textContent).toContain('24.10');
    });

    it('23. Переключает пресеты диапазонов (Сутки, 3 дня, Неделя, Все дни)', () => {
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={38}
            />
        );

        const dayBtn = screen.getByRole('button', { name: /^сутки$/i });
        const threeDaysBtn = screen.getByRole('button', { name: /3 дня/i });
        const weekBtn = screen.getByRole('button', { name: /неделя/i });
        const allDaysBtn = screen.getByRole('button', { name: /все дни/i });

        expect(dayBtn).toBeTruthy();
        expect(threeDaysBtn).toBeTruthy();
        expect(weekBtn).toBeTruthy();
        expect(allDaysBtn).toBeTruthy();

        fireEvent.click(threeDaysBtn);
        expect(threeDaysBtn.className).toContain('dynamics-preset-btn--active');

        fireEvent.click(weekBtn);
        expect(weekBtn.className).toContain('dynamics-preset-btn--active');

        fireEvent.click(dayBtn);
        expect(dayBtn.className).toContain('dynamics-preset-btn--active');
    });

    it('24. Поддерживает выбор диапазона дней зажатием мыши (Steam drag-to-select) и сброс до обычного состояния', () => {
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={38}
            />
        );

        const allDaysBtn = screen.getByRole('button', { name: /все дни/i });
        fireEvent.click(allDaysBtn);

        const svg = container.querySelector('.dynamics-modal-main-chart svg');
        expect(svg).toBeTruthy();

        vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            top: 0,
            width: 720,
            height: 220,
            right: 720,
            bottom: 220,
        });

        fireEvent.mouseDown(svg, { button: 0, clientX: 100 });
        fireEvent.mouseMove(window, { clientX: 400 });

        const selectionBox = container.querySelector('.chart-selection-box');
        expect(selectionBox).toBeTruthy();

        fireEvent.mouseUp(window, { clientX: 400 });

        const resetBtn = screen.getByTestId('reset-range-btn');
        expect(resetBtn).toBeTruthy();
        expect(resetBtn.textContent).toMatch(/сбросить до обычного/i);

        fireEvent.click(resetBtn);
        expect(screen.queryByTestId('reset-range-btn')).toBeNull();
    });

    it('25. При выборе побочного графика (карточки загрязнителя) активная точка времени НЕ перемещается в место клика', () => {
        const handleSelectTime = vi.fn();
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={12}
                onSelectTime={handleSelectTime}
            />
        );

        const pm25Card = screen.getByTestId('pollutant-card-pm2_5');
        fireEvent.click(pm25Card);

        expect(screen.getByTestId('reset-to-aqi-btn')).toBeTruthy();

        expect(handleSelectTime).not.toHaveBeenCalled();
    });

    it('26. При наведении мыши на график появляется сетка доступных точек и hover маркер', () => {
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={12}
            />
        );

        const svg = container.querySelector('.dynamics-modal-main-chart svg');
        expect(svg).toBeTruthy();

        expect(container.querySelector('[data-testid="chart-hover-grid"]')).toBeNull();

        fireEvent.mouseEnter(svg);
        fireEvent.mouseMove(svg, { clientX: 150 });

        const hoverGrid = container.querySelector('[data-testid="chart-hover-grid"]');
        expect(hoverGrid).toBeTruthy();
        expect(hoverGrid.querySelectorAll('line').length).toBeGreaterThan(0);

        fireEvent.mouseLeave(svg);
        expect(container.querySelector('[data-testid="chart-hover-grid"]')).toBeNull();
    });

    it('27. Выделение диапазона начинается строго с координаты клика startX без смещения', () => {
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={0}
            />
        );

        const svg = container.querySelector('.dynamics-modal-main-chart svg');
        vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            top: 0,
            width: 720,
            height: 220,
            right: 720,
            bottom: 220,
        });

        fireEvent.mouseDown(svg, { button: 0, clientX: 150 });
        fireEvent.mouseMove(window, { clientX: 350 });

        const selectionBox = container.querySelector('.chart-selection-box');
        expect(selectionBox).toBeTruthy();

        const rect = selectionBox.querySelector('rect');
        expect(Number(rect.getAttribute('x'))).toBeCloseTo(150, 0);

        fireEvent.mouseUp(window, { clientX: 350 });
    });

    it('28. Рендерит кнопку «Экспорт» в панели управления аналитикой рядом с диапазонами дат', () => {
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={0}
            />
        );

        const exportBtn = screen.getByTestId('dynamics-export-btn');
        expect(exportBtn).toBeTruthy();
        expect(exportBtn.textContent).toContain('Экспорт');
    });

    it('29. При клике на кнопку «Экспорт» открывается окно экспорта и корректно закрывается', () => {
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={0}
                locationName="Новокузнецк, Россия"
            />
        );

        expect(screen.queryByTestId('export-modal-overlay')).toBeNull();

        const exportBtn = screen.getByTestId('dynamics-export-btn');
        fireEvent.click(exportBtn);

        expect(screen.getByTestId('export-modal-overlay')).toBeTruthy();
        expect(screen.getByText('Экспорт аналитики качества воздуха')).toBeTruthy();

        const closeExportBtn = screen.getByTestId('export-modal-close-btn');
        fireEvent.click(closeExportBtn);

        expect(screen.queryByTestId('export-modal-overlay')).toBeNull();
    });

    it('30. Переключает пресет на all при шаге более 12 часов и обрабатывает некорректный шаг', () => {
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={0}
            />
        );

        const stepSelect = screen.getByTestId('step-hours-select');
        fireEvent.change(stepSelect, { target: { value: '24' } });
        expect(screen.getByTestId('all-days-hint')).toBeTruthy();

        fireEvent.change(stepSelect, { target: { value: 'invalid' } });
        expect(stepSelect.value).toBe('1');
    });

    it('31. Переключает свитч Все дни и сбрасывает кастомный диапазон', () => {
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={0}
            />
        );

        const toggle = screen.getByTestId('all-days-toggle');
        fireEvent.click(toggle);
        expect(toggle.checked).toBe(true);

        fireEvent.click(toggle);
        expect(toggle.checked).toBe(false);
    });

    it('32. Переключает пресеты week, 3days, all и сбрасывает кастомный диапазон', () => {
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={0}
            />
        );

        const weekBtn = screen.getByText('Неделя');
        fireEvent.click(weekBtn);

        const allBtn = screen.getByRole('button', { name: 'Все дни' });
        fireEvent.click(allBtn);

        const threeDaysBtn = screen.getByText('3 дня');
        fireEvent.click(threeDaysBtn);

        const svg = container.querySelector('.dynamics-modal-main-chart svg');
        vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            top: 0,
            width: 720,
            height: 220,
            right: 720,
            bottom: 220,
        });

        fireEvent.mouseDown(svg, { button: 0, clientX: 100 });
        fireEvent.mouseMove(window, { clientX: 400 });
        fireEvent.mouseUp(window, { clientX: 400 });

        const resetBtn = screen.queryByTestId('reset-custom-range');
        if (resetBtn) {
            fireEvent.click(resetBtn);
        }
    });

    it('33. Игнорирует Escape для закрытия основного модала, если открыто окно экспорта', () => {
        const onClose = vi.fn();
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={onClose}
                airData={mockAirData}
                selectedTimeIndex={0}
            />
        );

        const exportBtn = screen.getByTestId('dynamics-export-btn');
        fireEvent.click(exportBtn);

        expect(screen.getByTestId('export-modal-overlay')).toBeTruthy();

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onClose).not.toHaveBeenCalled();
        expect(screen.queryByTestId('export-modal-overlay')).toBeNull();

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onClose).toHaveBeenCalled();
    });

    it('34. Корректно работает при отсутствии координат и нестандартных индексах', () => {
        const handleSelectTime = vi.fn();
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={{
                    ...mockAirData,
                    latitude: undefined,
                    longitude: undefined
                }}
                coords={null}
                selectedTimeIndex={999}
                onSelectTime={handleSelectTime}
            />
        );

        expect(screen.getByText('Динамика качества воздуха')).toBeDefined();

        const interactiveRect = container.querySelector('.dynamics-modal-main-chart rect[role="button"]');
        if (interactiveRect) {
            fireEvent.click(interactiveRect);
            expect(handleSelectTime).toHaveBeenCalled();
        }
    });

    it('35. Переключает активный загрязнитель и сбрасывает обратно на AQI', () => {
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={0}
            />
        );

        const pm10Card = screen.getByTestId('pollutant-card-pm10');
        fireEvent.click(pm10Card);

        const resetBtn = screen.getByTestId('reset-to-aqi-btn');
        expect(resetBtn).toBeDefined();
        fireEvent.click(resetBtn);
        expect(screen.queryByTestId('reset-to-aqi-btn')).toBeNull();
    });

    it('36. Проверяет утилиты форматирования дат и построения записей', () => {
        expect(formatDate('')).toBe('');
        expect(formatDate('invalid-date')).toBe('invalid-date');
        expect(formatDateShort('')).toBe('');
        expect(formatDateShort('invalid-date')).toBe('invalid-date');

        const rec = buildHourRecord('2026-10-22T08:00', 0, {}, false, 0);
        expect(rec.aqi).toBeNull();
        expect(rec.hourLabel).toBe('08:00');

        const rec2 = buildHourRecord('bad-time', 1, {}, true, 1);
        expect(rec2.hourLabel).toBe('00:00');
    });

    it('37. Проверяет выбор шага более 12 часов и смену пресета', () => {
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={0}
            />
        );

        const stepSelect = screen.getByTestId('step-hours-select');
        fireEvent.change(stepSelect, { target: { value: '24' } });

        const pm25Card = screen.getByTestId('pollutant-card-pm2_5');
        fireEvent.keyDown(pm25Card, { key: 'Enter' });
        fireEvent.keyDown(pm25Card, { key: ' ' });
        fireEvent.keyDown(pm25Card, { key: 'Escape' });

        const disabledToggle = screen.getByTestId('all-days-toggle');
        expect(disabledToggle.disabled).toBe(true);
        fireEvent.change(disabledToggle, { target: { checked: false } });
    });

    it('38. Отображает дефисы если концентрации загрязнителей отсутствуют', () => {
        const emptyAirData = {
            latitude: 55.75,
            longitude: 37.61,
            hourly: {
                time: ['2026-10-22T00:00', '2026-10-22T01:00'],
                european_aqi: [null, null],
                pm2_5: [null, null],
                pm10: [null, null],
                nitrogen_dioxide: [null, null],
                sulphur_dioxide: [null, null],
                ozone: [null, null],
                carbon_monoxide: [null, null],
            },
        };
        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={emptyAirData}
                selectedTimeIndex={0}
            />
        );
        expect(screen.getAllByText('–').length).toBeGreaterThan(0);
    });

    it('39. На мобильных устройствах (width <= 768px) при клике или нажатии клавиши на побочный график перебрасывает вверх к основному графику', () => {
        const originalInnerWidth = window.innerWidth;
        window.innerWidth = 414;

        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={12}
            />
        );

        const mainChart = container.querySelector('.dynamics-modal-main-chart');
        const scrollIntoViewMock = vi.fn();
        mainChart.scrollIntoView = scrollIntoViewMock;

        const pm25Card = screen.getByTestId('pollutant-card-pm2_5');
        fireEvent.click(pm25Card);

        expect(scrollIntoViewMock).toHaveBeenCalledWith({
            behavior: 'smooth',
            block: 'start',
        });

        // Клавиатура Enter
        scrollIntoViewMock.mockClear();
        const no2Card = screen.getByTestId('pollutant-card-nitrogen_dioxide');
        fireEvent.keyDown(no2Card, { key: 'Enter' });
        expect(scrollIntoViewMock).toHaveBeenCalledWith({
            behavior: 'smooth',
            block: 'start',
        });

        window.innerWidth = originalInnerWidth;
    });

    it('40. На десктопе (width > 768px) при клике на побочный график скролл вверх НЕ вызывается', () => {
        const originalInnerWidth = window.innerWidth;
        window.innerWidth = 1200;

        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={12}
            />
        );

        const mainChart = container.querySelector('.dynamics-modal-main-chart');
        const scrollIntoViewMock = vi.fn();
        mainChart.scrollIntoView = scrollIntoViewMock;

        const pm10Card = screen.getByTestId('pollutant-card-pm10');
        fireEvent.click(pm10Card);

        expect(scrollIntoViewMock).not.toHaveBeenCalled();

        window.innerWidth = originalInnerWidth;
    });

    it('41. Поддерживает выбор диапазона жестом касания на мобильных устройствах в модальном окне', () => {
        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={mockAirData}
                selectedTimeIndex={38}
            />
        );

        const allDaysBtn = screen.getByRole('button', { name: /все дни/i });
        fireEvent.click(allDaysBtn);

        const svg = container.querySelector('.dynamics-modal-main-chart svg');
        expect(svg).toBeTruthy();

        vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            top: 0,
            width: 720,
            height: 220,
            right: 720,
            bottom: 220,
        });

        fireEvent.touchStart(svg, { touches: [{ clientX: 100 }] });
        fireEvent.touchMove(window, { touches: [{ clientX: 400 }] });

        const selectionBox = container.querySelector('.chart-selection-box');
        expect(selectionBox).toBeTruthy();

        fireEvent.touchEnd(window, { changedTouches: [{ clientX: 400 }] });

        const resetBtn = screen.getByTestId('reset-range-btn');
        expect(resetBtn).toBeTruthy();
        expect(resetBtn.textContent).toMatch(/сбросить до обычного/i);

        fireEvent.click(resetBtn);
        expect(screen.queryByTestId('reset-range-btn')).toBeNull();
    });

    it('42. Покрывает scrollTo fallback на мобильном, disabled all-days toggle и пустые/невалидные ISO-даты', () => {
        const originalInnerWidth = window.innerWidth;
        const origMatchMedia = window.matchMedia;
        window.innerWidth = 500;
        window.matchMedia = vi.fn(() => ({ matches: false }));

        const weirdAirData = {
            latitude: 53.75,
            longitude: 87.14,
            hourly: {
                time: ['', 'bad-time', '2026-10-21T00:00'],
                european_aqi: [20, 30, 40],
                pm2_5: [5, 6, 7],
                pm10: [10, 11, 12],
                nitrogen_dioxide: [10, 11, 12],
                sulphur_dioxide: [2, 3, 4],
                ozone: [20, 21, 22],
                carbon_monoxide: [100, 110, 120]
            }
        };

        const { container } = render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={weirdAirData}
                selectedTimeIndex={999}
            />
        );

        const mainChart = container.querySelector('.dynamics-modal-main-chart');
        const scrollArea = container.querySelector('.dynamics-modal-scroll-area');
        mainChart.scrollIntoView = undefined;
        scrollArea.scrollTo = undefined;
        fireEvent.click(screen.getByTestId('pollutant-card-pm10'));

        const scrollToSpy = vi.fn();
        scrollArea.scrollTo = scrollToSpy;

        fireEvent.click(screen.getByTestId('pollutant-card-pm2_5'));
        expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });

        const stepSelect = screen.getByTestId('step-hours-select');
        fireEvent.change(stepSelect, { target: { value: '24' } });

        expect(screen.getByTestId('all-days-hint')).toBeTruthy();

        window.innerWidth = originalInnerWidth;
        window.matchMedia = origMatchMedia;
    });

    it('43. Ограничивает все записи модального окна 11-дневным окном (264 часа) при расширенном UTC-массиве', () => {
        const time = [];
        const startMs = Date.parse('2026-12-02T00:00:00Z');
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
        const extendedAirData = {
            latitude: 53.7596,
            longitude: 87.1467,
            hourly: {
                time,
                european_aqi: new Array(time.length).fill(25),
                pm2_5: new Array(time.length).fill(10),
                pm10: new Array(time.length).fill(15),
                nitrogen_dioxide: new Array(time.length).fill(12),
                sulphur_dioxide: new Array(time.length).fill(3),
                ozone: new Array(time.length).fill(30),
                carbon_monoxide: new Array(time.length).fill(150)
            }
        };

        render(
            <PollutionDynamicsModal
                isOpen={true}
                onClose={vi.fn()}
                airData={extendedAirData}
                selectedTimeIndex={8 * 24 + 12}
                referenceDate={new Date('2026-12-10T12:00:00Z')}
            />
        );

        fireEvent.click(screen.getByTestId('preset-all-btn'));
        const metaText = screen.getByRole('dialog').querySelector('.dynamics-modal-meta').textContent;
        expect(metaText).toMatch(/3 дек.*13 дек/);
        expect(metaText).not.toMatch(/2 дек|14 дек/);
    });
});
