import { useEffect, useRef, type PointerEvent } from 'react';

export function useSidebarSwipe(open: boolean, onClose: () => void) {
  const gesture = useRef<{
    id: number;
    x: number;
    y: number;
    started: number;
    offset: number;
    dragging: boolean;
    element: HTMLElement;
  } | null>(null);
  const suppressClickUntil = useRef(0);
  const reset = () => {
    const current = gesture.current;
    if (!current) return;
    gesture.current = null;
    current.element.classList.remove('journal-dragging');
    current.element.style.removeProperty('--journal-drag');
    if (current.element.hasPointerCapture(current.id))
      current.element.releasePointerCapture(current.id);
  };
  useEffect(() => {
    if (!open) reset();
    return reset;
  }, [open]);
  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      suppressClickUntil.current = 0;
      if (
        !open ||
        event.pointerType !== 'touch' ||
        !event.isPrimary ||
        !matchMedia('(max-width: 700px)').matches
      )
        return;
      if (
        (event.target as Element).closest(
          'dialog, input, textarea, select, [contenteditable="true"]',
        )
      )
        return;
      gesture.current = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        started: performance.now(),
        offset: 0,
        dragging: false,
        element: event.currentTarget,
      };
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const current = gesture.current;
      if (!current || event.pointerId !== current.id) return;
      const dx = event.clientX - current.x,
        dy = event.clientY - current.y;
      if (!current.dragging) {
        if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
          reset();
          return;
        }
        if (dx >= -8 || Math.abs(dx) <= Math.abs(dy) * 1.25) return;
        current.dragging = true;
        current.element.setPointerCapture(current.id);
        current.element.classList.add('journal-dragging');
      }
      current.offset = Math.max(-current.element.offsetWidth, Math.min(0, dx));
      current.element.style.setProperty('--journal-drag', `${current.offset}px`);
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const current = gesture.current;
      if (!current || current.id !== event.pointerId) return;
      if (current.dragging) {
        suppressClickUntil.current = performance.now() + 350;
        const distance = -current.offset;
        const speed = distance / Math.max(1, performance.now() - current.started);
        if (
          distance >= Math.min(64, current.element.offsetWidth * 0.25) ||
          (distance > 24 && speed > 0.5)
        )
          onClose();
      }
      reset();
    },
    onPointerCancel: reset,
    onLostPointerCapture: reset,
    onClickCapture(event: React.MouseEvent<HTMLElement>) {
      if (performance.now() < suppressClickUntil.current) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };
}
