import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const inertLockCounts = new WeakMap();
const originallyInertElements = new WeakSet();

function isElementFocusable(el, container) {
  let cur = el;
  while (cur) {
    if (cur.hasAttribute?.('hidden') || cur.hasAttribute?.('inert') || cur.inert) {
      return false;
    }
    if (cur.getAttribute?.('aria-hidden') === 'true') {
      return false;
    }
    if (typeof window !== 'undefined' && window.getComputedStyle) {
      const style = window.getComputedStyle(cur);
      if (style && (style.display === 'none' || style.visibility === 'hidden')) {
        return false;
      }
    }
    if (cur === container) break;
    cur = cur.parentElement;
  }
  return true;
}

function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) =>
    isElementFocusable(el, container)
  );
}

function lockBackgroundInert(container) {
  const locked = [];
  let cur = container;

  while (cur && cur.parentElement && cur !== document.body) {
    const parent = cur.parentElement;
    for (const sibling of Array.from(parent.children)) {
      if (sibling === cur) continue;
      const count = inertLockCounts.get(sibling) || 0;
      if (count === 0) {
        if (sibling.inert || sibling.hasAttribute('inert')) {
          originallyInertElements.add(sibling);
        } else {
          originallyInertElements.delete(sibling);
          sibling.inert = true;
          if (typeof sibling.setAttribute === 'function') {
            sibling.setAttribute('inert', '');
          }
        }
      }
      inertLockCounts.set(sibling, count + 1);
      locked.push(sibling);
    }
    cur = parent;
  }

  return () => {
    for (const el of locked) {
      const count = inertLockCounts.get(el) || 0;
      if (count <= 1) {
        inertLockCounts.delete(el);
        if (!originallyInertElements.has(el)) {
          el.inert = false;
          if (typeof el.removeAttribute === 'function') {
            el.removeAttribute('inert');
          }
        }
        originallyInertElements.delete(el);
      } else {
        inertLockCounts.set(el, count - 1);
      }
    }
  };
}

function isTopmostDialog(container) {
  const openDialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
  return openDialogs.length === 0 || openDialogs[openDialogs.length - 1] === container;
}

/**
 * Удерживает фокус (Tab / Shift+Tab) внутри активного модального диалога,
 * изолирует фон через inert и возвращает фокус на исходный элемент при закрытии.
 */
export default function useFocusTrap(containerRef, isActive) {
  const previousFocusRef = useRef(null);

  useEffect(() => {
    if (!isActive) return;
    const container = containerRef.current;
    if (!container) return;

    previousFocusRef.current = document.activeElement;
    const releaseInert = lockBackgroundInert(container);

    const focusFirstInside = () => {
      const currentContainer = containerRef.current;
      if (!currentContainer) return;
      const focusables = getFocusableElements(currentContainer);
      if (focusables.length > 0 && typeof focusables[0].focus === 'function') {
        focusables[0].focus({ preventScroll: true });
      } else if (typeof currentContainer.focus === 'function') {
        currentContainer.focus({ preventScroll: true });
      }
    };

    if (!container.contains(document.activeElement)) {
      focusFirstInside();
    }

    const handleKeyDown = (e) => {
      if (e.key !== 'Tab') return;

      const currentContainer = containerRef.current;
      if (!currentContainer || !isTopmostDialog(currentContainer)) {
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

    const handleFocusIn = (e) => {
      const currentContainer = containerRef.current;
      if (!currentContainer || !isTopmostDialog(currentContainer)) {
        return;
      }
      const target = e.target;
      if (!target || typeof target.nodeType !== 'number' || !currentContainer.contains(target)) {
        focusFirstInside();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('focusin', handleFocusIn, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('focusin', handleFocusIn, true);
      releaseInert();
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected && !prev.closest?.('[inert]') && typeof prev.focus === 'function') {
        prev.focus({ preventScroll: true });
      }
    };
  }, [containerRef, isActive]);
}
