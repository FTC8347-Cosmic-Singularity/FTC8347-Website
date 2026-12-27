import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type DOMAttributes,
  type ReactNode,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';
import './tooltip.css';

export type TooltipTrigger<T extends HTMLElement> = Pick<
  DOMAttributes<T>,
  'onPointerEnter' | 'onPointerLeave' | 'onPointerDownCapture' | 'onFocus' | 'onBlur' | 'onClickCapture'
> & { ref: Ref<T>; 'aria-describedby': string };

type Props<T extends HTMLElement> = {
  text: string;
  /** Put these props on the actual focusable button or link. */
  children: (trigger: TooltipTrigger<T>) => ReactNode;
};

export function Tooltip<T extends HTMLElement = HTMLButtonElement>({ text, children }: Props<T>) {
  const id = useId();
  const anchor = useRef<T>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const focused = useRef(false);
  const touch = useRef(false);
  const [phase, setPhase] = useState<'closed' | 'waiting' | 'open'>('closed');
  const open = phase === 'open';

  function close() {
    clearTimeout(timer.current);
    setPhase('closed');
  }

  function show() {
    clearTimeout(timer.current);
    setPhase('open');
  }

  function leave() {
    clearTimeout(timer.current);
    if (!open) close();
    else if (!focused.current) timer.current = setTimeout(close, 120);
  }

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (phase === 'closed') return;
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }
    function outside(event: PointerEvent) {
      if (event.composedPath().some((node) => node === anchor.current || node === bubble.current)) return;
      close();
    }
    document.addEventListener('keydown', escape, true);
    document.addEventListener('pointerdown', outside, true);
    return () => {
      document.removeEventListener('keydown', escape, true);
      document.removeEventListener('pointerdown', outside, true);
    };
  }, [phase]);

  useLayoutEffect(() => {
    const trigger = anchor.current;
    const tip = bubble.current;
    if (!open || !trigger || !tip) return;
    const viewport = window.visualViewport;
    function position() {
      if (!trigger || !tip) return;
      const margin = 8;
      const gap = 6;
      const bounds = trigger.getBoundingClientRect();
      const left = viewport?.offsetLeft ?? 0;
      const top = viewport?.offsetTop ?? 0;
      const right = left + (viewport?.width ?? document.documentElement.clientWidth);
      const bottom = top + (viewport?.height ?? document.documentElement.clientHeight);
      tip.style.maxWidth = `min(22rem, ${Math.max(0, right - left - 2 * margin)}px)`;
      const { width, height } = tip.getBoundingClientRect();
      const below = bounds.bottom + gap;
      const above = bounds.top - gap - height;
      const y = below + height <= bottom - margin || above < top + margin ? below : above;
      const x = bounds.left + (bounds.width - width) / 2;
      tip.style.left = Math.max(left + margin, Math.min(x, right - margin - width)) + 'px';
      tip.style.top = Math.max(top + margin, Math.min(y, bottom - margin - height)) + 'px';
    }
    position();
    const size = new ResizeObserver(position);
    size.observe(trigger);
    size.observe(tip);
    const visibility = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) close();
    });
    visibility.observe(trigger);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    return () => {
      size.disconnect();
      visibility.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
    };
  }, [open]);

  const container = (open && anchor.current?.closest('dialog[open]')) || document.body;
  return (
    <>
      {children({
        ref: anchor,
        'aria-describedby': id,
        onPointerEnter: (event) => {
          if (event.pointerType === 'touch') return;
          clearTimeout(timer.current);
          if (open) return;
          setPhase('waiting');
          timer.current = setTimeout(show, 180);
        },
        onPointerLeave: (event) => {
          if (event.pointerType !== 'touch') leave();
        },
        onPointerDownCapture: (event) => {
          touch.current = event.pointerType === 'touch';
        },
        onFocus: (event) => {
          if (!event.currentTarget.matches(':focus-visible')) return;
          focused.current = true;
          show();
        },
        onBlur: () => {
          focused.current = false;
          close();
        },
        onClickCapture: (event) => {
          if (event.detail > 0 && touch.current) {
            touch.current = false;
            if (open) close();
            else show();
          }
        },
      })}
      {createPortal(
        <span
          id={id}
          ref={bubble}
          className="anchor-tooltip"
          role="tooltip"
          hidden={!open}
          onClick={(event) => event.stopPropagation()}
          onPointerEnter={(event) => {
            if (event.pointerType !== 'touch') clearTimeout(timer.current);
          }}
          onPointerLeave={(event) => {
            if (event.pointerType !== 'touch') leave();
          }}
        >
          {text}
        </span>,
        container,
      )}
    </>
  );
}
