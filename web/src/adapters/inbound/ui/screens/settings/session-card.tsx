import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { type JSX, useState } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../../application/services";
import { useService } from "../../app/container-context";
import { Button } from "../../design-system/button";
import { Card } from "../../design-system/card";
import { Dialog } from "../../design-system/dialog";
import { ErrorNotice } from "../../forms/error-notice";

/**
 * Sign out on this device, or on every device after a confirmation.
 *
 * @returns The card.
 */
export function SessionCard(): JSX.Element {
  const { t } = useTranslation();
  const signOut = useService(TOKENS.signOut);
  const signOutEverywhere = useService(TOKENS.signOutEverywhere);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [failure, setFailure] = useState<unknown>(null);

  const run = (action: () => Promise<void>): void => {
    setBusy(true);
    setFailure(null);
    action()
      .then((): void => {
        // Forget everything held for this person before the next one can sign in.
        queryClient.clear();
        void navigate({ to: "/sign-in" });
      })
      .catch((error: unknown): void => {
        setFailure(error);
        setBusy(false);
        setConfirming(false);
      });
  };

  return (
    <Card aria-labelledby="session-title">
      <h2 id="session-title" className="font-serif text-lg text-ink">
        {t("settings.session.title")}
      </h2>
      <p className="mt-1 mb-4 text-sm text-ink-2">{t("settings.session.description")}</p>
      {failure === null ? null : <ErrorNotice error={failure} className="mb-4" />}
      <div className="flex flex-wrap gap-3">
        <Button
          disabled={busy}
          onClick={(): void => {
            run((): Promise<void> => signOut.execute());
          }}
        >
          <LogOut aria-hidden="true" className="size-4" />
          {t("auth.signOut.action")}
        </Button>
        <Button
          disabled={busy}
          onClick={(): void => {
            setConfirming(true);
          }}
        >
          {t("settings.session.everywhere")}
        </Button>
      </div>
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("settings.session.confirmTitle")}
        description={t("settings.session.confirmBody")}
        closeLabel={t("nav.close")}
      >
        <div className="flex flex-wrap justify-end gap-3">
          <Button
            onClick={(): void => {
              setConfirming(false);
            }}
          >
            {t("common.cancel")}
          </Button>
          <Button
            variant="primary"
            disabled={busy}
            onClick={(): void => {
              run((): Promise<void> => signOutEverywhere.execute());
            }}
          >
            {t("settings.session.confirmAction")}
          </Button>
        </div>
      </Dialog>
    </Card>
  );
}
