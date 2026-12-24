import type { ReactNode } from 'react';

const tones = {
  neutral: 'border-zinc-700 text-zinc-300',
  accent: 'border-accent-700 bg-accent-900 text-accent-200',
  green: 'border-sprout-600/70 bg-sprout-500/15 text-sprout-300',
  amber: 'border-amber-600/70 bg-amber-500/15 text-amber-300',
  red: 'border-bad/60 bg-bad/15 text-accent-300',
  blue: 'border-lilac-400/50 bg-lilac-400/10 text-lilac-300',
};

type BadgeTone = keyof typeof tones;

interface BadgeProps {
  readonly children: ReactNode;
  readonly tone?: BadgeTone;
  readonly className?: string;
}

export function Badge({ children, tone = 'neutral', className = '' }: Readonly<BadgeProps>) {
  return (
    <span
      className={`inline-flex h-5 items-center gap-1 rounded-full border px-1.5 text-[12px] font-medium whitespace-nowrap ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
