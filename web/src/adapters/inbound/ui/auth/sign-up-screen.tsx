import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { MailCheck } from "lucide-react";
import { type JSX, useState } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../application/services";
import type { IPaymentInfo } from "../../../../domain/account/types";
import { useService } from "../app/container-context";
import { Card } from "../design-system/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../design-system/tabs";
import { ErrorNotice } from "../forms/error-notice";
import { InviteSignUpForm } from "./invite-sign-up-form";
import { PayCard } from "./pay-card";
import { PublicPage } from "./public-page";
import { RequestAccessForm } from "./request-access-form";

/**
 * Confirmation shown after a request is sent.
 *
 * @returns The confirmation card.
 */
function RequestSent(): JSX.Element {
  const { t } = useTranslation();
  return (
    <Card role="status" className="flex flex-col items-center gap-3 p-6 text-center">
      <MailCheck aria-hidden="true" className="size-8 text-good" />
      <h2 className="font-serif text-lg text-ink">{t("signup.sent.title")}</h2>
      <p className="text-sm text-ink-2">{t("signup.sent.body")}</p>
      <Link to="/sign-in" className="text-sm text-link underline">
        {t("signup.sent.toSignIn")}
      </Link>
    </Card>
  );
}

/** Props for `RequestSection`. */
interface IRequestSectionProps {
  /** Payment details. */
  readonly info: IPaymentInfo;
}

/**
 * The pay-to-join half of the page: the payment card and the request form side by side on a wide
 * screen, stacked on a phone.
 *
 * @param props - Payment details.
 * @returns The section.
 */
function RequestSection(props: IRequestSectionProps): JSX.Element {
  const { info } = props;
  const { t } = useTranslation();
  const [sent, setSent] = useState<boolean>(false);
  if (sent) {
    return <RequestSent />;
  }
  return (
    <div className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] md:items-start">
      <PayCard info={info} heading="h3" />
      <Card aria-labelledby="request-title">
        <h3 id="request-title" className="font-serif text-lg text-ink">
          {t("signup.request.title")}
        </h3>
        <p className="mt-1 mb-4 text-sm text-ink-2">{t("signup.request.description")}</p>
        <RequestAccessForm
          onSent={(): void => {
            setSent(true);
          }}
        />
      </Card>
    </div>
  );
}

/**
 * The sign-up page. What it offers follows the server's setting: invite code only, payment
 * request only, or both as two tabs.
 *
 * @returns The page.
 */
export function SignUpScreen(): JSX.Element {
  const { t } = useTranslation();
  const loadInfo = useService(TOKENS.loadSignupInfo);
  const info = useQuery({
    queryKey: ["signup-info"],
    queryFn: (): Promise<IPaymentInfo> => loadInfo.execute(),
  });

  const body = ((): JSX.Element => {
    if (info.isPending) {
      return (
        <p role="status" className="text-sm text-ink-2">
          {t("signup.loading")}
        </p>
      );
    }
    if (info.isError) {
      return <ErrorNotice error={info.error} />;
    }
    const mode = info.data.signupMode;
    if (mode === "invite_only") {
      return (
        <Card className="mx-auto w-full max-w-md">
          <h2 className="font-serif text-lg text-ink">{t("signup.invite.title")}</h2>
          <p className="mt-1 mb-4 text-sm text-ink-2">{t("signup.invite.description")}</p>
          <InviteSignUpForm />
        </Card>
      );
    }
    if (mode === "request_only") {
      return <RequestSection info={info.data} />;
    }
    return (
      <Tabs defaultValue="request">
        <TabsList aria-label={t("signup.ways")}>
          <TabsTrigger value="request">{t("signup.tabs.request")}</TabsTrigger>
          <TabsTrigger value="invite">{t("signup.tabs.invite")}</TabsTrigger>
        </TabsList>
        <TabsContent value="request">
          <RequestSection info={info.data} />
        </TabsContent>
        <TabsContent value="invite">
          <Card className="mx-auto w-full max-w-md">
            <h2 className="font-serif text-lg text-ink">{t("signup.invite.title")}</h2>
            <p className="mt-1 mb-4 text-sm text-ink-2">{t("signup.invite.description")}</p>
            <InviteSignUpForm />
          </Card>
        </TabsContent>
      </Tabs>
    );
  })();

  return (
    <PublicPage wide>
      <div className="flex w-full flex-col gap-5">
        <div>
          <h1 className="font-serif text-xl text-ink md:text-2xl">{t("signup.title")}</h1>
          <p className="mt-1 text-sm text-ink-2">{t("signup.description")}</p>
        </div>
        {body}
        <p className="text-sm text-ink-2">
          {t("signup.haveAccount")}{" "}
          <Link to="/sign-in" className="text-link underline">
            {t("signup.signIn")}
          </Link>
        </p>
      </div>
    </PublicPage>
  );
}
