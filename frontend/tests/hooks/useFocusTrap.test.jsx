import { useState, useRef } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import useFocusTrap from '../../src/hooks/useFocusTrap';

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
});
