import type { PointerEvent } from 'react';

import { motion } from './motion';

/** For an element with a `.glow` inside: keeps the soft light under the pointer. */
class PointerLight {
  public readonly follow = (event: PointerEvent<HTMLElement>): void => {
    if (event.pointerType !== 'mouse' || motion.level() !== 'full') return;
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--gx', `${(event.clientX - box.left).toFixed(0)}px`);
    event.currentTarget.style.setProperty('--gy', `${(event.clientY - box.top).toFixed(0)}px`);
  };
}

export const pointerLight = new PointerLight();
