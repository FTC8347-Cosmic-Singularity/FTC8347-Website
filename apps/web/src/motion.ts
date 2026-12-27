import { useEffect } from 'react';
import './motion.css';

// The graphics respond to the pointer. Input targets stay in their layout boxes.
export function useMotion() {
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    let stop: (() => void) | undefined;
    function sync() {
      stop?.();
      stop = media.matches ? undefined : listen();
    }
    sync();
    media.addEventListener('change', sync);
    return () => {
      stop?.();
      media.removeEventListener('change', sync);
    };
  }, []);
}

function listen() {
  const controller = new AbortController();
  const options = { passive: true, signal: controller.signal };
  const effects = new Map<Element, Animation>();
  function play(element: Element, frames: Keyframe[], duration: number) {
    effects.get(element)?.cancel();
    const motion = element.animate(frames, { duration, easing: 'cubic-bezier(.18,.8,.24,1)' });
    effects.set(element, motion);
    motion.onfinish = motion.oncancel = () => {
      if (effects.get(element) === motion) effects.delete(element);
    };
  }

  let hovered: HTMLElement | null = null;
  let frame = 0;
  function clear() {
    cancelAnimationFrame(frame);
    hovered?.style.removeProperty('--aim-x');
    hovered?.style.removeProperty('--aim-y');
    hovered = null;
  }
  document.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse' || !(e.target instanceof Element)) return;
      const section = e.target.closest<HTMLElement>('.mast');
      if (section !== hovered) clear();
      if (!section) return;
      hovered = section;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const bounds = section.getBoundingClientRect();
        const x = (e.clientX - bounds.left) / Math.max(1, bounds.width) - 0.5;
        const y = (e.clientY - bounds.top) / Math.max(1, bounds.height) - 0.5;
        section.style.setProperty('--aim-x', (x * 38).toFixed(1) + 'px');
        section.style.setProperty('--aim-y', (y * 18).toFixed(1) + 'px');
      });
    },
    options,
  );
  window.addEventListener('blur', clear, options);
  document.addEventListener('pointerleave', clear, options);
  document.addEventListener('scroll', clear, options);

  document.addEventListener(
    'click',
    (e) => {
      if (!(e.target instanceof Element)) return;
      const control = e.target.closest('button:not(:disabled),a.btn,summary');
      if (!control) return;
      const icon = control.querySelector('svg.lucide');
      if (
        icon &&
        control.matches('.out-controls button, .out-days button, .out-clock button, .out-plan-title button')
      )
        play(icon, [{ scale: '.9' }, { scale: '1' }], 155);
      if (
        control.matches('.out-controls button, .out-days button, .out-clock button, .out-plan-title button')
      ) {
        const plan = document.querySelector('#month-plan');
        if (plan)
          play(
            plan,
            [
              { opacity: 0.64, clipPath: 'inset(0 0 35% 0)' },
              { opacity: 1, clipPath: 'inset(0)' },
            ],
            275,
          );
      }
    },
    { ...options, capture: true },
  );

  return () => {
    controller.abort();
    clear();
    effects.forEach((effect) => effect.cancel());
    effects.clear();
  };
}
