'use client';

import { useTranslations } from 'next-intl';
import type { ChangeEvent, ReactNode } from 'react';

import { Button, ButtonLink } from '@/shared/ui/button';
import { PasswordField } from '@/shared/ui/password-field';
import { TextField } from '@/shared/ui/text-field';
import { useFocusOn } from '@/shared/ui/use-focus-on';

import { useAwake } from '../viewmodel/use-awake';
import { useErrorWords } from '../viewmodel/use-error-words';
import { useGoOn } from '../viewmodel/use-go-on';
import { useInvite } from '../viewmodel/use-invite';
import { usePageSecret } from '../viewmodel/use-page-secret';

import { AccessFrame } from './access-frame';
import { Failure } from './failure';
import { useRefocus } from './use-refocus';
import { Waking } from './waking';

/** What the link itself can be wrong with. Asking again would not help with any of these. */
const DEAD = ['LINK_UNKNOWN', 'LINK_USED', 'LINK_EXPIRED'] as const;

type Model = ReturnType<typeof useInvite>;

const who = (chunks: ReactNode) => (
  <span translate="no" className="text-zinc-100">
    {chunks}
  </span>
);

/** A heading that takes the focus when the page turns into what it heads. */
function Heading({ children }: { readonly children: string }) {
  const ref = useFocusOn<HTMLHeadingElement>(children);
  return (
    <h2 ref={ref} tabIndex={-1} className="section-title outline-none">
      {children}
    </h2>
  );
}

function ToSignIn() {
  const t = useTranslations('session.join');
  return (
    <ButtonLink href="/sign-in" className="w-full">
      {t('toSignIn')}
    </ButtonLink>
  );
}

function Failed({ model }: { readonly model: Model }) {
  const t = useTranslations('session.join');
  const words = useErrorWords();
  const { errorCode } = model;
  const dead = DEAD.find((code) => code === errorCode);
  return (
    <>
      <Heading>{t('failedTitle')}</Heading>
      <Failure words={dead === undefined ? words.of(errorCode, model.retryAfter) : t(dead)} />
      {dead === undefined && errorCode !== 'SUSPENDED' && (
        <Button variant="primary" className="w-full" onClick={model.retry}>
          {t('again')}
        </Button>
      )}
      <ToSignIn />
    </>
  );
}

type Invitation = NonNullable<Model['invite']>;

/** What went wrong with the button, if anything did. */
function Refused({ isClass, model }: Readonly<{ isClass: boolean; model: Model }>) {
  const t = useTranslations('session.join');
  const words = useErrorWords();
  const { errorCode, retryAfter } = model;
  if (errorCode === undefined) return null;
  // A dead link gets this page's own words. The answer to a Join that worked may have been lost, so it leads to sign in.
  const dead = DEAD.find((code) => code === errorCode);
  const own = () => {
    if (isClass && errorCode === 'WRONG_PASSWORD') return t('hasAccount');
    if (isClass && errorCode === 'LINK_USED') return t('full');
    return dead === undefined ? words.of(errorCode, retryAfter) : t(dead);
  };
  return (
    <>
      <Failure words={own()} isQuiet={model.isPasswordRefused} />
      {dead !== undefined && <ToSignIn />}
    </>
  );
}

interface LinkFieldProps {
  readonly model: Model;
  readonly name: 'displayName' | 'email' | 'password';
  readonly label: string;
  readonly hint?: string;
}

/** One field of the form that uses a link. */
function LinkField({ model, name, label, hint }: LinkFieldProps) {
  const words = useErrorWords();
  const { form } = model;
  const autoComplete = { displayName: 'name', email: 'username', password: 'new-password' }[name];
  return (
    <form.Field name={name}>
      {(field) => (
        <form.Subscribe selector={(state) => state.submissionAttempts}>
          {(attempt) => {
            const shared = {
              label,
              name,
              autoComplete,
              attempt,
              error: words.field(field.state.meta.errors),
              value: field.state.value,
              onChange: (event: ChangeEvent<HTMLInputElement>) => {
                field.handleChange(event.target.value);
              },
            };
            if (name === 'password') return <PasswordField {...shared} {...(hint !== undefined && { hint })} />;
            return <TextField {...shared} type={name === 'email' ? 'email' : 'text'} />;
          }}
        </form.Subscribe>
      )}
    </form.Field>
  );
}

/** What the link is, above its fields. */
function About({ invite }: { readonly invite: Invitation }) {
  const t = useTranslations('session.join');
  const titles = { personal: t('personalTitle'), class: t('classTitle'), sign_in: t('signInTitle') };
  const hints = { class: t('classHint'), sign_in: t('signInHint') };
  return (
    <>
      <Heading>{titles[invite.kind]}</Heading>
      {invite.kind === 'personal' ? (
        invite.email !== null && (
          <p className="text-[13px] wrap-anywhere text-zinc-400">
            {t.rich('personalFor', { email: invite.email, who })}
          </p>
        )
      ) : (
        <p className="text-[13px] text-zinc-400">{hints[invite.kind]}</p>
      )}
    </>
  );
}

/** The form that uses the link. */
function LinkForm({ invite, model }: Readonly<{ invite: Invitation; model: Model }>) {
  const t = useTranslations('session.join');
  const { form } = model;
  const { kind, email } = invite;
  const passwordRef = useRefocus(model.refusals);
  const name = invite.displayName ?? email;
  const signInAs =
    name === null
      ? t('signInPlain')
      : t.rich('signInAs', { name, who: (chunks) => <span translate="no">{chunks}</span> });
  const idle = kind === 'sign_in' ? signInAs : t('join');
  const busy = kind === 'sign_in' ? t('signingIn') : t('joining');
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <About invite={invite} />
      {kind !== 'sign_in' && <LinkField model={model} name="displayName" label={t('name')} />}
      {kind === 'class' && <LinkField model={model} name="email" label={t('email')} />}
      {/* For password managers: whose password the one below is. */}
      {kind !== 'class' && email !== null && (
        <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      )}
      <div ref={passwordRef}>
        <LinkField
          model={model}
          name="password"
          label={kind === 'sign_in' ? t('newPassword') : t('password')}
          // The page is not told whether there is an account, so this is said in a way that is true either way.
          {...(kind === 'personal' && { hint: t('personalHint') })}
        />
      </div>
      <Refused isClass={kind === 'class'} model={model} />
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          // The longest name wraps instead of leaving the button: one line looks as it did.
          <Button
            type="submit"
            variant="primary"
            className="h-auto! w-full flex-wrap py-1.5 wrap-anywhere whitespace-normal! md:min-h-9"
            disabled={isSubmitting}
          >
            {isSubmitting ? busy : idle}
          </Button>
        )}
      </form.Subscribe>
    </form>
  );
}

interface ReadyProps {
  readonly isSignedIn: boolean;
  readonly model: Model;
}

function Ready({ isSignedIn, model }: ReadyProps) {
  const t = useTranslations('session.join');
  const { invite } = model;
  if (invite === undefined) return null;
  return (
    <>
      <LinkForm invite={invite} model={model} />
      {isSignedIn && <p className="text-[13px] text-zinc-400">{t('signedInHere')}</p>}
    </>
  );
}

function Invite({ isSignedIn }: Readonly<Omit<ReadyProps, 'model'>>) {
  const t = useTranslations('session.join');
  const model = useInvite();
  const { status, isAccepted } = model;
  useGoOn(isAccepted, '/dashboard');

  const announced = (
    // Always there, so that what appears in it is read out.
    <p role="status" className="text-[13px] text-zinc-400 empty:hidden">
      {(status === 'reading' || status === 'looking') && t('checking')}
      {status === 'accepted' && t('done')}
    </p>
  );

  return (
    <div className="space-y-3">
      {announced}
      {status === 'no-link' && (
        <>
          <Heading>{t('noLinkTitle')}</Heading>
          <p className="text-[13px] text-zinc-400">{t('noLink')}</p>
          <ToSignIn />
        </>
      )}
      {status === 'failed' && <Failed model={model} />}
      {status === 'ready' && <Ready isSignedIn={isSignedIn} model={model} />}
    </div>
  );
}

export function JoinPage() {
  const t = useTranslations('session.join');
  const awake = useAwake();
  // Taken out of the address bar at once, not only when the API has woken up.
  const { secret } = usePageSecret();
  return (
    <AccessFrame lead={t('lead')}>
      {/* Another link starts afresh, with nothing of what the one before was told. */}
      {awake.isAwake ? <Invite key={secret?.id} isSignedIn={awake.isSignedIn} /> : <Waking {...awake} />}
    </AccessFrame>
  );
}
