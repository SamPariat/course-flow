import 'react';

declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/consistent-indexed-object-style -- Only an interface can add to React's own.
  interface CSSProperties {
    /** Custom properties that motion.css and index.css read. */
    [variable: `--${string}`]: string | number | undefined;
  }
}
