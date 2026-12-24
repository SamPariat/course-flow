import { fileURLToPath } from 'node:url';

export const OLD_APP = 'http://localhost:4303';
/** The same old app built with accounts. */
export const OLD_APP_WITH_ACCOUNTS = 'http://localhost:4305';
/** The made-up account service that build is told about. */
export const ACCOUNT_SERVICE = 'accounts-parity.invalid';
export const SITE = 'http://localhost:4300';
/** The old app's saved data after its "Use the example plan" button. */
export const EXAMPLE_PLAN = fileURLToPath(new URL('../results-setup/example-plan.json', import.meta.url));
