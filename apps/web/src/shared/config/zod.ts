// The one way to Zod. By default it makes code from text to check faster, which our content policy refuses: the browser
// then logs an issue on every page. This has to be said before any schema is made, so everything imports `z` from here.
// cspell:ignore jitless -- Zod's own name for the setting.
import { z } from 'zod';

z.config({ jitless: true });

export { z } from 'zod';
