'use client';

import { useSyncExternalStore } from 'react';

import { motion, type MotionLevel } from './motion';

function subscribe(onChange: () => void): () => void {
  addEventListener(motion.changed, onChange);
  return () => {
    removeEventListener(motion.changed, onChange);
  };
}

export function useMotion(): MotionLevel {
  return useSyncExternalStore(
    subscribe,
    () => motion.level(),
    () => 'off',
  );
}
