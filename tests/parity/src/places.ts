import { fileURLToPath } from 'node:url';

/** The first two digits of every port, as in `tests/e2e/src/addresses.ts`. */
const STACK = process.env['STACK'] ?? '43';

export const OLD_APP = `http://localhost:${STACK}03`;
/** The same old app built with accounts. */
export const OLD_APP_WITH_ACCOUNTS = `http://localhost:${STACK}05`;
/** The made-up account service that build is told about. */
export const ACCOUNT_SERVICE = 'accounts-parity.invalid';
export const SITE = `http://localhost:${STACK}00`;
/** The old app's saved data after its "Use the example plan" button. */
export const EXAMPLE_PLAN = fileURLToPath(new URL('../results-setup/example-plan.json', import.meta.url));
