import { HardDrive, Pause, Play, RotateCcw, Timer } from "lucide-react";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { DEFAULT_LANGUAGE, isLanguage, localeFor } from "../../../../domain/language/language";
import { formatClock } from "../../../../domain/timer/study-timer";
import { Button } from "../design-system/button";
import type { IStudyTimerView } from "../hooks/use-study-timer";

/** Props for `StatusBar`. */
export interface IStatusBarProps {
  /** The study timer. */
  readonly timer: IStudyTimerView;
  /** Starts the timer (the shell also announces it). */
  readonly onStart: () => void;
  /** Pauses the timer (the shell also announces it). */
  readonly onPause: () => void;
}

/**
 * Thin bar at the bottom: where data is saved, a visible note while sample data is wired,
 * and the study timer controls.
 *
 * @param props - The timer and its handlers.
 * @returns The status bar.
 */
export function StatusBar(props: IStatusBarProps): JSX.Element {
  const { timer, onStart, onPause } = props;
  const { t, i18n } = useTranslation();
  const locale = localeFor(isLanguage(i18n.language) ? i18n.language : DEFAULT_LANGUAGE);

  return (
    <footer
      aria-label={t("status.bar")}
      className="fixed inset-x-0 bottom-0 z-30 flex h-statusbar items-center justify-between gap-2 border-t border-line bg-bg px-3 text-xs text-ink-2 md:left-sidebar"
    >
      <div className="flex min-w-0 items-center gap-2">
        <HardDrive aria-hidden="true" className="hidden size-3.5 shrink-0 sm:block" />
        <span className="truncate">{t("status.saved")}</span>
        <span
          title={t("status.sampleHint")}
          className="shrink-0 rounded-xs border border-warn px-1.5 text-warn"
        >
          {t("status.sample")}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {timer.running || timer.hasTime ? (
          <span role="timer" aria-label={t("timer.label")} className="px-1 font-mono text-ink">
            {formatClock(timer.elapsedMs, locale)}
          </span>
        ) : null}
        {timer.running ? (
          <Button variant="ghost" onClick={onPause} className="min-h-6 px-2 text-xs">
            <Pause aria-hidden="true" className="size-3.5" />
            {t("timer.pause")}
          </Button>
        ) : (
          <Button variant="ghost" onClick={onStart} className="min-h-6 px-2 text-xs">
            {timer.hasTime ? (
              <Play aria-hidden="true" className="size-3.5" />
            ) : (
              <Timer aria-hidden="true" className="size-3.5" />
            )}
            {timer.hasTime ? t("timer.resume") : t("timer.start")}
          </Button>
        )}
        {!timer.running && timer.hasTime ? (
          <Button variant="ghost" onClick={timer.reset} className="min-h-6 px-2 text-xs">
            <RotateCcw aria-hidden="true" className="size-3.5" />
            {t("timer.reset")}
          </Button>
        ) : null}
      </div>
    </footer>
  );
}
