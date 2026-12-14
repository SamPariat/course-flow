import { Link } from "@tanstack/react-router";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "../design-system/button";
import { EmptyState } from "../design-system/empty-state";

/**
 * Shown for an address that matches no screen.
 *
 * @returns The not-found screen.
 */
export function NotFoundScreen(): JSX.Element {
  const { t } = useTranslation();
  return (
    <EmptyState
      title={t("errors.notFoundTitle")}
      description={t("errors.notFoundDescription")}
      action={
        <Button asChild variant="primary">
          <Link to="/">{t("errors.goHome")}</Link>
        </Button>
      }
    />
  );
}
