import { expect, test as setup } from '@playwright/test';

import { Camera } from '../src/camera.ts';
import { EXAMPLE_PLAN, OLD_APP } from '../src/places.ts';

setup('fill the old app with its example plan', async ({ page }) => {
  await new Camera(page).prepare();
  await page.goto(`${OLD_APP}/#/course-planner`);
  const wizard = page.getByTestId('setup-wizard');
  await wizard.getByRole('button', { name: 'Use the example plan' }).click();
  await expect(wizard).toBeHidden();
  await page.context().storageState({ path: EXAMPLE_PLAN, indexedDB: true });
});
