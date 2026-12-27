import { useLayoutEffect, useRef, type ReactNode } from 'react';

// Only the underline travels. Buttons and the active content change on the same render.
export function Selection({
  children,
  label,
  className,
}: {
  children: ReactNode;
  label: string;
  className: string;
}) {
  const group = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = group.current!;
    const bar = marker.current!;
    const selected = host.querySelector<HTMLElement>('[aria-pressed="true"]');
    bar.hidden = !selected;
    if (!selected) return;
    const place = (animate = false) => {
      // Keep fractional edges at browser zoom and avoid scaling a one-pixel layer.
      const bounds = host.getBoundingClientRect();
      const button = selected.getBoundingClientRect();
      const zoom = host.currentCSSZoom || 1;
      const top = (button.bottom - bounds.top) / zoom + host.scrollTop - host.clientTop + 'px';
      const left = (button.left - bounds.left) / zoom + host.scrollLeft - host.clientLeft + 'px';
      const width = button.width / zoom + 'px';
      if (bar.style.top === top && bar.style.left === left && bar.style.width === width) return;
      bar.style.transition = animate && bar.style.top === top ? '' : 'none';
      bar.style.top = top;
      bar.style.left = left;
      bar.style.width = width;
    };
    place(true);
    const observer = new ResizeObserver(() => place());
    host.querySelectorAll('button').forEach((button) => observer.observe(button));
    observer.observe(host);
    return () => observer.disconnect();
  });
  return (
    <div className={'selection ' + className} ref={group} role="group" aria-label={label}>
      {children}
      <div aria-hidden className="selection-line" ref={marker} />
    </div>
  );
}
