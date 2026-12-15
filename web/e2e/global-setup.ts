/**
 * Waits until the dev server answers, so the first test does not race the container start.
 *
 * @returns Resolves once the server is up.
 */
export default async function globalSetup(): Promise<void> {
  const base = process.env["E2E_BASE_URL"] ?? "http://localhost:5180";
  for (let attempt = 0; attempt < 90; attempt += 1) {
    try {
      const response = await fetch(`${base}/api/v1/signup/info`);
      if (response.ok) {
        return;
      }
    } catch {
      // Not up yet.
    }
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 1000);
    });
  }
  throw new Error(`${base} (and the API behind it) did not come up`);
}
