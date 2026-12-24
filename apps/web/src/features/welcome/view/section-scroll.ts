import { motion } from '@/shared/ui/motion';

/** Moves the page to one of its sections, smoothly unless animations are off. */
class SectionScroll {
  public readonly to = (id: string): void => {
    const behavior = motion.level() === 'off' ? 'auto' : 'smooth';
    if (id === 'home') window.scrollTo({ top: 0, behavior });
    else document.querySelector(`#${id}`)?.scrollIntoView({ behavior, block: 'start' });
  };
}

export const sectionScroll = new SectionScroll();
