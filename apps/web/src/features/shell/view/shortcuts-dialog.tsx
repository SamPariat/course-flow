'use client';

import { useTranslations } from 'next-intl';

import { Dialog } from '@/shared/ui/dialog';

import { useModKey } from '../viewmodel/use-mod-key';
import { useNavigation } from '../viewmodel/use-navigation';

const GENERAL = [
  { keys: 'search', does: 'everything' },
  { keys: 'slash', does: 'everything' },
  { keys: 'actions', does: 'actions' },
  { keys: 'help', does: 'list' },
  { keys: 'close', does: 'close' },
  { keys: 'timer', does: 'timer' },
] as const;

interface ShortcutsDialogProps {
  readonly open: boolean;
  onClose(): void;
}

export function ShortcutsDialog(props: Readonly<ShortcutsDialogProps>) {
  const { open } = props;
  const t = useTranslations('shell');
  const mod = useModKey();
  const { sections } = useNavigation();
  return (
    <Dialog
      open={open}
      onClose={() => {
        props.onClose();
      }}
      title={t('shortcuts.title')}
      size="md"
    >
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        <section>
          <h3 className="mb-1.5 text-[12px] font-medium text-zinc-500">{t('shortcuts.general')}</h3>
          <dl className="space-y-1">
            {GENERAL.map(({ keys, does }) => (
              <div key={keys} className="flex items-center justify-between gap-3 text-[13px]">
                <dt className="text-zinc-300">{t(`shortcuts.${does}`)}</dt>
                <dd>
                  <kbd className="kbd">{t(`shortcuts.keys.${keys}`, { mod })}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <h3 className="mb-1.5 text-[12px] font-medium text-zinc-500">{t('shortcuts.goTo')}</h3>
          <dl className="space-y-1">
            {sections.map((section) => (
              <div key={section.id} className="flex items-center justify-between gap-3 text-[13px]">
                <dt className="text-zinc-300">{t(`names.${section.id}`)}</dt>
                <dd>
                  <kbd className="kbd">{t('shortcuts.keys.go')}</kbd>{' '}
                  <kbd className="kbd">{t('shortcuts.keys.letter', { letter: section.key.toUpperCase() })}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </Dialog>
  );
}
