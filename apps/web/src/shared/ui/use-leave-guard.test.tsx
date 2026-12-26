import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ui from '../../../messages/en/ui.json';

import { ConfirmProvider } from './confirm';
import { unsavedWork } from './unsaved-work';
import { useLeaveGuard } from './use-leave-guard';

/** What a link of the site does when nothing stops it: Next goes there unless the click was taken. */
const went = vi.fn();

function Form({ isUnsaved }: { readonly isUnsaved: boolean }) {
  useLeaveGuard(isUnsaved);
  return null;
}

const link = (href: string, extra: Record<string, string> = {}) => (
  <a
    href={href}
    {...extra}
    onClick={(event) => {
      if (!event.defaultPrevented) went(href);
      event.preventDefault();
    }}
  >
    {href}
  </a>
);

function draw(isUnsaved: boolean, forms = 1) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ ui }}>
      <ConfirmProvider>
        {Array.from({ length: forms }, (_, at) => (
          <Form key={at} isUnsaved={isUnsaved} />
        ))}
        {link('/settings')}
        {link('#main')}
        {link('https://elsewhere.test/a')}
        {link('/new-tab', { target: '_blank' })}
        {link('/same-page?tab=2', { 'data-stays': '' })}
      </ConfirmProvider>
    </NextIntlClientProvider>,
  );
}

const click = (name: string, options = {}) => fireEvent.click(screen.getByRole('link', { name }), options);
const closeTab = () => {
  const event = new Event('beforeunload', { cancelable: true });
  dispatchEvent(event);
  return event.defaultPrevented;
};

afterEach(() => {
  cleanup();
  went.mockReset();
});

describe('useLeaveGuard', () => {
  it('leaves everything alone while nothing is unsaved', () => {
    draw(false);
    click('/settings');
    expect(went).toHaveBeenCalledWith('/settings');
    expect(closeTab()).toBe(false);
  });

  it('says that there is unsaved work for as long as there is', () => {
    const drawn = draw(true);
    expect(unsavedWork.isAny).toBe(true);
    drawn.unmount();
    expect(unsavedWork.isAny).toBe(false);
  });

  it('has the browser ask before the tab is closed', () => {
    draw(true);
    expect(closeTab()).toBe(true);
  });

  it('asks before a link of the site is followed, and stays on Cancel', async () => {
    draw(true);
    click('/settings');
    const dialog = await screen.findByRole('alertdialog', { name: 'Leave without saving?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await Promise.resolve();
    expect(went).not.toHaveBeenCalled();
  });

  it('follows the link once the person says so, asking once for two forms', async () => {
    draw(true, 2);
    click('/settings');
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Leave' }));
    await vi.waitFor(() => {
      expect(went).toHaveBeenCalledWith('/settings');
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    // It was for that one time.
    click('/settings');
    expect(await screen.findByRole('alertdialog')).toBeTruthy();
  });

  it('does not ask about links that keep what was typed', () => {
    draw(true);
    for (const name of ['#main', 'https://elsewhere.test/a', '/new-tab', '/same-page?tab=2']) click(name);
    click('/settings', { ctrlKey: true });
    click('/settings', { metaKey: true });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(went).toHaveBeenCalledTimes(6);
  });
});
