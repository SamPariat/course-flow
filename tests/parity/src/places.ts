import { fileURLToPath } from 'node:url';

export const OLD_APP = 'http://localhost:4303';
export const SITE = 'http://localhost:4300';
/** The old app's saved data after its "Use the example plan" button. */
export const EXAMPLE_PLAN = fileURLToPath(new URL('../results-setup/example-plan.json', import.meta.url));
