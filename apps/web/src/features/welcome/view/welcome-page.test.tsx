import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { signedIn, signedOut } from '@/features/shell/view/answers';
import { renderView } from '@/shared/providers/view-harness';

import { messages } from '../../../../messages/en';

import { InsideLink } from './inside-link';
import { WelcomeHeader } from './welcome-header';
import { WelcomePage } from './welcome-page';

const hrefOf = (name: string) => screen.queryByRole('link', { name })?.getAttribute('href');

const draw = (reply: typeof signedIn | typeof signedOut) =>
  renderView(
    <>
      <WelcomeHeader name="CourseFlow" brand={null} />
      <InsideLink first="startJourney" />
    </>,
    messages,
    () => reply,
  );

describe('the ways in from the welcome page', () => {
  afterEach(cleanup);

  it('lead to sign in, before anything is known and when signed out', async () => {
    const { sent } = draw(signedOut);
    expect(hrefOf('Sign In')).toBe('/sign-in');
    expect(hrefOf('Get Started')).toBe('/sign-in');
    expect(hrefOf('Start Your Journey')).toBe('/sign-in');
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
  });

  it('lead to the dashboard when signed in, with nothing left to sign in to', async () => {
    draw(signedIn);
    await waitFor(() => {
      expect(hrefOf('Get Started')).toBe('/dashboard');
    });
    expect(hrefOf('Start Your Journey')).toBe('/dashboard');
    expect(screen.queryByRole('link', { name: 'Sign In' })).toBeNull();
  });

  it('has each of the four cards open its own screen, as the old page does', () => {
    renderView(<WelcomePage />, messages, () => signedOut);
    for (const [card, address] of [
      ['Plan your days', '/course-planner'],
      ['Watch your lectures', '/classroom'],
      ['See real progress', '/subjects'],
      ['Time your study', '/analytics'],
    ] as const) {
      expect(hrefOf(card)).toBe(address);
    }
  });
});
