/** Search engines and AI assistants that are welcome to read the public pages. */
const CRAWLERS = [
  '*',
  'Googlebot',
  'Bingbot',
  'Applebot',
  'DuckDuckBot',
  'Google-Extended',
  'Applebot-Extended',
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'CCBot',
];

/** The API, and every page that shows a person their own things. */
const PRIVATE = [
  '/api/',
  '/admin',
  '/analytics',
  '/classroom',
  '/course-planner',
  '/dashboard',
  '/device',
  '/group',
  '/join',
  '/mock',
  '/planner',
  '/practice',
  '/questions',
  '/rescue',
  '/search',
  '/settings',
  '/subjects',
  '/topics',
];

export class CrawlerRules {
  /** One group for all of them: a crawler that is named ignores the group for `*`. */
  public rules() {
    return [{ userAgent: CRAWLERS, allow: '/', disallow: PRIVATE }];
  }
}
