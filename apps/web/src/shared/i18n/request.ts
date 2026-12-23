import { getRequestConfig } from 'next-intl/server';

import { messages } from '../../../messages/en';

import { MadeUpLanguage } from './made-up-language';

/** next-intl reads this while the site is built. The site is plain files, so there is one language for each build. */
export default getRequestConfig(() => ({
  locale: 'en',
  messages: process.env['MADE_UP_LANGUAGE'] === '1' ? new MadeUpLanguage().translate(messages) : messages,
  timeZone: 'UTC',
  // A text that is missing must stop the build, not show its key to a student.
  onError: (error) => {
    throw error;
  },
}));
