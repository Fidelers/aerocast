import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.getAttribute('aria-hidden') === 'true') return false;
    const style = typeof window !== 'undefined' && window.getComputedStyle
      ? window.getComputedStyle(el)
      : null;
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
    return true;
  });
}

/**
 * Удерживает фокус (Tab / Shift+Tab) внутри активного модального диалога
 * и возвращает фокус на исходный элемент при закрытии.
 */
export default function useFocusTrap(containerRef, isActive) {
  const previousFocusRef = useRef(null);

  useEffect(() => {
    if (!isActive) return;
    const container = containerRef.current;
    if (!container) return;

    previousFocusRef.current = document.activeElement;

    if (!container.contains(document.activeElement)) {
      const focusables = getFocusableElements(container);
      if (focusables.length > 0 && typeof focusables[0].focus === 'function') {
        focusables[0].focus({ preventScroll: true });
      } else if (typeof container.focus === 'function') {
        container.focus({ preventScroll: true });
      }
    }

    const handleKeyDown = (e) => {
      if (e.key !== 'Tab') return;

      const currentContainer = containerRef.current;
      if (!currentContainer) return;

      // В стеке вложенных модалок фокус перехватывает только верхний диалог
      const openDialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (openDialogs.length > 0 && openDialogs[openDialogs.length - 1] !== currentContainer) {
        return;
      }

      const focusables = getFocusableElements(currentContainer);
      if (focusables.length === 0) {
        e.preventDefault();
        if (typeof currentContainer.focus === 'function') {
          currentContainer.focus({ preventScroll: true });
        }
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (e.shiftKey) {
        if (active === first || !currentContainer.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !currentContainer.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected && typeof prev.focus === 'function') {
        prev.focus({ preventScroll: true });
      }
    };
  }, [containerRef, isActive]);
}
