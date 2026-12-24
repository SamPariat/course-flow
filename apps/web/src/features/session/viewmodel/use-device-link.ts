'use client';

import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { Problems } from '@/shared/api/problems';
import { numberFormats } from '@/shared/config/number-format';
import { useContainer } from '@/shared/providers/container-context';

/**
 * A code that signs another device in, with the time it has left. A new one is made only when somebody asks, so a screen
 * left open does not go on offering a way in.
 */
export function useDeviceLink() {
  const { deviceLinks, page } = useContainer();
  const [madeAt, setMadeAt] = useState(0);
  const [now, setNow] = useState(0);
  const link = useMutation({
    mutationFn: async () => deviceLinks.create(),
    onSuccess: () => {
      setMadeAt(Date.now());
      setNow(Date.now());
    },
    gcTime: 0,
  });

  // Counted from when the answer came: this device's clock can be wrong, but it does run.
  const secondsLeft = Math.max(0, Math.ceil((link.data?.secondsLeft ?? 0) - (now - madeAt) / 1000));
  const isRunning = secondsLeft > 0;

  useEffect(() => {
    if (!isRunning) return;
    const clock = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(clock);
    };
  }, [isRunning]);

  return {
    /** Also renews: the code before stops mattering. */
    create: () => {
      link.mutate();
    },
    isCreating: link.isPending,
    code: link.data?.code,
    /** What the QR code holds. */
    url: link.data === undefined ? undefined : page.linkTo('/device', link.data.code),
    secondsLeft,
    /** As a clock shows it, such as 4:59. */
    timeLeft: numberFormats.clock(secondsLeft),
    isExpired: link.data !== undefined && !isRunning,
    errorCode: Problems.codeOfFailure(link.error),
  };
}
