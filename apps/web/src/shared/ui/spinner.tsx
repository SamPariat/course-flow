import { useTranslations } from 'next-intl';

export function Spinner() {
  const t = useTranslations('ui');
  return (
    <output
      className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-zinc-700 border-t-accent-400"
      aria-label={t('loading')}
    />
  );
}
