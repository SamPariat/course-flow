import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { isUpiLink, svgDataUrl } from "../../../../domain/account/qr";
import type { IPaymentInfo } from "../../../../domain/account/types";
import { Button } from "../design-system/button";
import { Card } from "../design-system/card";
import { formatRupees } from "../format/format";
import { useLanguage } from "../format/use-language";

/** Props for `PayCard`. */
export interface IPayCardProps {
  /** Payment details from the server. */
  readonly info: IPaymentInfo;
  /** Heading level to use; the page decides. */
  readonly heading?: "h2" | "h3";
}

/**
 * "Pay to join": the QR the server made, who to pay, the UPI ID and the amount. The QR is shown
 * through an `<img>` with a `data:` URL, so the server's SVG is never added to the page as markup.
 * On a phone, a button opens the UPI app. The app never handles money: it only shows these details.
 *
 * @param props - The payment details.
 * @returns The card.
 */
export function PayCard(props: IPayCardProps): JSX.Element {
  const { info, heading: Heading = "h2" } = props;
  const { t } = useTranslation();
  const { locale } = useLanguage();
  const link = info.upiLink !== null && isUpiLink(info.upiLink) ? info.upiLink : null;
  return (
    <Card aria-labelledby="pay-card-title" className="flex flex-col gap-4">
      <Heading id="pay-card-title" className="font-serif text-lg text-ink">
        {t("signup.pay.title")}
      </Heading>
      {info.qrSvg === null ? (
        <p className="text-sm text-ink-2">{t("signup.pay.notSet")}</p>
      ) : (
        // A light square with a quiet zone: the SVG already has 2 modules of margin and this padding
        // adds 16 px (4 modules at the drawn size), so phone cameras can read it on the dark theme.
        <div
          data-testid="qr-tile"
          className="size-48 shrink-0 self-center rounded-md bg-qr-tile p-4"
        >
          <img
            src={svgDataUrl(info.qrSvg)}
            alt={t("signup.pay.qrAltNamed", {
              payee: info.payeeName ?? info.upiId ?? "",
              amount:
                info.amountInr === null
                  ? t("signup.pay.amountOpen")
                  : formatRupees(info.amountInr, locale),
            })}
            width={160}
            height={160}
            className="block size-full"
          />
        </div>
      )}
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        {info.payeeName === null ? null : (
          <>
            <dt className="text-ink-2">{t("signup.pay.payee")}</dt>
            <dd className="m-0 min-w-0 break-words text-ink">{info.payeeName}</dd>
          </>
        )}
        {info.upiId === null ? null : (
          <>
            <dt className="text-ink-2">{t("signup.pay.upiId")}</dt>
            <dd className="m-0 min-w-0 font-mono break-all text-ink">{info.upiId}</dd>
          </>
        )}
        <dt className="text-ink-2">{t("signup.pay.amount")}</dt>
        <dd className="m-0 text-ink">
          {info.amountInr === null
            ? t("signup.pay.amountOpen")
            : formatRupees(info.amountInr, locale)}
        </dd>
        {info.paymentNote === null ? null : (
          <>
            <dt className="text-ink-2">{t("signup.pay.note")}</dt>
            <dd className="m-0 min-w-0 break-words text-ink">{info.paymentNote}</dd>
          </>
        )}
      </dl>
      {link === null ? null : (
        <Button asChild variant="primary" className="md:hidden">
          <a href={link}>{t("signup.pay.openApp")}</a>
        </Button>
      )}
      <p className="text-xs text-ink-3">{t("signup.pay.noMoney")}</p>
    </Card>
  );
}
