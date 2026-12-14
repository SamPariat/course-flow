/**
 * Accepts a "go here after signing in" path only when it stays on this site, so a crafted link
 * cannot send someone elsewhere after they sign in.
 *
 * @param next - The `next` search parameter, if any.
 * @returns The path when it is a same-site absolute path, otherwise `/`.
 */
export function safeNextPath(next: string | undefined): string {
  if (next === undefined) {
    return "/";
  }
  const sameSite = next.startsWith("/") && !next.startsWith("//") && !next.includes("\\");
  const loop = next === "/sign-in" || next.startsWith("/sign-in?") || next.startsWith("/sign-up");
  return sameSite && !loop ? next : "/";
}
