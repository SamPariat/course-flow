import { Search } from 'lucide-react';
import type { ComponentProps } from 'react';

interface SearchFieldProps extends Omit<ComponentProps<'input'>, 'onChange' | 'value'> {
  /** The accessible name, also shown while the field is empty. */
  readonly label: string;
  readonly value: string;
  onChange(text: string): void;
}

export function SearchField({ label, value, onChange, className = '', ...rest }: Readonly<SearchFieldProps>) {
  return (
    <div className={`relative min-w-56 flex-1 ${className}`}>
      <Search
        size={15}
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400"
      />
      <input
        className="field h-9 pl-9"
        placeholder={label}
        aria-label={label}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        {...rest}
      />
    </div>
  );
}
