/** One piece of a class list: a class name, or a falsy value that is skipped. */
export type TClassPart = string | false | null | undefined;

/**
 * Joins class names, skipping falsy parts.
 *
 * @param parts - Class names or falsy values.
 * @returns The class list as one string.
 */
export function cx(...parts: readonly TClassPart[]): string {
  return parts
    .filter((part: TClassPart): part is string => typeof part === "string" && part !== "")
    .join(" ");
}

/**
 * Marks a string as Tailwind classes. It returns the string unchanged; its only job is to let
 * Prettier sort the classes inside variant maps and constants.
 *
 * @param classes - Tailwind class names.
 * @returns The same class names.
 */
export function tw(classes: string): string {
  return classes;
}
