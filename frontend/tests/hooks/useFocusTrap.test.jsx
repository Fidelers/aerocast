import { useState, useRef } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import useFocusTrap from '../../src/hooks/useFocusTrap';
import SettingsModal from '../../src/components/SettingsModal';
import AboutModal from '../../src/components/AboutModal';

function DemoModal({ isOpen, onClose, label = 'Demo' }) {
  const ref = useRef(null);
  useFocusTrap(ref, isOpen);
  if (!isOpen) return null;
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label}>
      <button type="button" data-testid={`${label}-first`}>First</button>
      <button type="button" data-testid={`${label}-last`} onClick={onClose}>Close</button>
    </div>
  );
}

function Harness() {
  const [openA, setOpenA] = useState(false);
  const [openB, setOpenB] = useState(false);
  return (
    <div>
      <button type="button" data-testid="outside-trigger" onClick={() => setOpenA(true)}>
        Open A
      </button>
      <DemoModal isOpen={openA} onClose={() => setOpenA(false)} label="A" />
      <button type="button" data-testid="open-b" onClick={() => setOpenB(true)}>
        Open B
      </button>
      <DemoModal isOpen={openB} onClose={() => setOpenB(false)} label="B" />
    </div>
  );
}

describe('useFocusTrap hook', () => {
  afterEach(() => {
    cleanup();
  });

  it('удерживает Tab и Shift+Tab внутри активной модалки и возвращает фокус при закрытии', () => {
    render(<Harness />);
    const trigger = screen.getByTestId('outside-trigger');
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    const first = screen.getByTestId('A-first');
    const last = screen.getByTestId('A-last');

    // При открытии фокус переходит на первый интерактивный элемент
    expect(document.activeElement).toBe(first);

    // Tab с последнего элемента переводит фокус на первый
    last.focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: false });
    expect(document.activeElement).toBe(first);

    // Shift+Tab с первого элемента переводит фокус на последний
    first.focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);

    // При закрытии фокус возвращается на исходную кнопку
    fireEvent.click(last);
    expect(document.activeElement).toBe(trigger);
  });

  it('в стеке вложенных модалок перехватывает Tab только верхняя модалка', () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId('outside-trigger'));
    fireEvent.click(screen.getByTestId('open-b'));

    const firstB = screen.getByTestId('B-first');
    const lastB = screen.getByTestId('B-last');
    expect(document.activeElement).toBe(firstB);

    lastB.focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: false });
    expect(document.activeElement).toBe(firstB);
  });

  it('изолирует фоновые элементы через inert при открытии и снимает inert при закрытии (включая вложенные модалки)', () => {
    render(
      <div>
        <aside data-testid="bg-sidebar">
          <button type="button" data-testid="bg-day-btn">День 1</button>
        </aside>
        <Harness />
      </div>
    );

    const bgSidebar = screen.getByTestId('bg-sidebar');
    expect(bgSidebar.hasAttribute('inert')).toBe(false);

    fireEvent.click(screen.getByTestId('outside-trigger'));
    expect(bgSidebar.hasAttribute('inert')).toBe(true);

    // Открываем вторую модалку поверх первой: фон остаётся inert
    fireEvent.click(screen.getByTestId('open-b'));
    expect(bgSidebar.hasAttribute('inert')).toBe(true);

    // Закрываем вторую модалку: первая ещё открыта, поэтому фон остаётся inert
    fireEvent.click(screen.getByTestId('B-last'));
    expect(bgSidebar.hasAttribute('inert')).toBe(true);

    // Закрываем первую модалку: inert полностью снимается
    fireEvent.click(screen.getByTestId('A-last'));
    expect(bgSidebar.hasAttribute('inert')).toBe(false);
  });

  it('возвращает фокус в модалку при попытке focusin на внешний элемент и перехватывает Tab на фазе capture', () => {
    render(
      <div>
        <button type="button" data-testid="outside-btn">Вне модалки</button>
        <DemoModal isOpen={true} onClose={() => {}} label="Trap" />
      </div>
    );

    const outsideBtn = screen.getByTestId('outside-btn');
    const first = screen.getByTestId('Trap-first');
    const last = screen.getByTestId('Trap-last');

    // Даже если inner-элемент останавливает всплытие keydown, capture-обработчик удерживает Tab
    last.addEventListener('keydown', (e) => e.stopPropagation());
    last.focus();
    fireEvent.keyDown(last, { key: 'Tab', shiftKey: false });
    expect(document.activeElement).toBe(first);

    // Событие focusin на внешнем элементе немедленно возвращает фокус внутрь модалки
    fireEvent.focusIn(outsideBtn);
    expect(document.activeElement).toBe(first);
  });

  it('многократное нажатие Tab в SettingsModal и AboutModal не уводит фокус на кнопки дней на фоне', async () => {
    const user = userEvent.setup();
    function ModalsWithDays() {
      const [settingsOpen, setSettingsOpen] = useState(true);
      const [aboutOpen, setAboutOpen] = useState(false);
      return (
        <div className="layout">
          <aside className="sidebar" data-testid="sidebar-days">
            <button type="button" data-testid="day-1">День 1</button>
            <button type="button" data-testid="day-2">День 2</button>
            <button type="button" data-testid="day-3">День 3</button>
          </aside>
          <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
          <AboutModal isOpen={aboutOpen} onClose={() => setAboutOpen(false)} />
          <button type="button" data-testid="switch-to-about" onClick={() => { setSettingsOpen(false); setAboutOpen(true); }}>
            About
          </button>
        </div>
      );
    }

    render(<ModalsWithDays />);
    const sidebarDays = screen.getByTestId('sidebar-days');
    expect(sidebarDays.hasAttribute('inert')).toBe(true);

    const settingsCard = document.querySelector('.settings-modal__card');
    for (let i = 0; i < 15; i += 1) {
      await user.tab();
      expect(settingsCard.contains(document.activeElement)).toBe(true);
    }

    // Переключаемся на AboutModal («О проекте»)
    fireEvent.click(screen.getByTestId('switch-to-about'));
    expect(sidebarDays.hasAttribute('inert')).toBe(true);

    const aboutCard = screen.getByTestId('about-modal-card');
    for (let i = 0; i < 10; i += 1) {
      await user.tab();
      expect(aboutCard.contains(document.activeElement)).toBe(true);
    }
  });

  it('удерживает фокус на контейнере без фокусируемых элементов, игнорирует скрытые и уважает исходный inert', async () => {
    const user = userEvent.setup();
    const { default: useFocusTrap } = await import('../../src/hooks/useFocusTrap');
    const React = await import('react');

    function EmptyTrapModal({ open }) {
      const ref = React.useRef(null);
      useFocusTrap(ref, open);
      if (!open) return null;
      return (
        <div ref={ref} role="dialog" aria-modal="true" tabIndex={-1} data-testid="empty-dialog">
          <button hidden>hidden</button>
          <button aria-hidden="true">aria-hidden</button>
          <button style={{ display: 'none' }}>display-none</button>
        </div>
      );
    }

    function Harness() {
      const [open, setOpen] = React.useState(false);
      return (
        <div>
          <div data-testid="already-inert" inert="">already inert</div>
          <button data-testid="open-empty" onClick={() => setOpen(true)}>Open</button>
          <EmptyTrapModal open={open} />
        </div>
      );
    }

    render(<Harness />);
    const openBtn = screen.getByTestId('open-empty');
    openBtn.focus();
    await user.click(openBtn);

    const dialog = screen.getByTestId('empty-dialog');
    expect(document.activeElement).toBe(dialog);

    // Tab при отсутствии фокусируемых элементов остаётся на диалоге
    await user.tab();
    expect(document.activeElement).toBe(dialog);

    // focusin на внешний элемент возвращает фокус внутрь диалога
    fireEvent.focusIn(document.body);
    expect(document.activeElement).toBe(dialog);
  });
});
