'use client';

import { useEffect, useState } from 'react';

/** `value` once it has stopped changing for `quiet` milliseconds: for asking the server about something being typed. */
export function useSettled<Value>(value: Value, quiet = 250): Value {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(value);
    }, quiet);
    return () => {
      clearTimeout(timer);
    };
  }, [value, quiet]);
  return settled;
}
