/** The first two digits of every port: `STACK=44` tests a second copy of the app, next to the usual one. */
const STACK = process.env['STACK'] ?? '43';

export const SITE = `http://localhost:${STACK}00`;
export const SITE_IN_MADE_UP_LANGUAGE = `http://localhost:${STACK}04`;
