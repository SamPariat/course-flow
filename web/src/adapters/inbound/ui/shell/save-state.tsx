import { HardDrive } from "lucide-react";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

/**
 * Card at the foot of the sidebar: where the data is saved and when the last backup was.
 *
 * @returns The save-state card.
 */
export function SaveStateCard(): JSX.Element {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-3 rounded-lg border border-line-strong bg-raised px-3 py-2.5">
      <HardDrive aria-hidden="true" className="size-4 shrink-0 text-good" />
      <div className="min-w-0 text-xs">
        <p className="font-medium text-ink">{t("status.saved")}</p>
        <p className="text-ink-2">{t("status.noBackup")}</p>
      </div>
    </div>
  );
}
