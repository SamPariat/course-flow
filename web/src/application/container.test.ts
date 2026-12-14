import { describe, expect, it } from "vitest";

import { Container } from "./container";

interface ITestServices {
  readonly greeting: string;
  readonly shout: string;
}

describe("Container", (): void => {
  it("builds each service once and lets factories resolve other services", (): void => {
    let greetingBuilds = 0;
    const container = new Container<ITestServices>({
      greeting: (): string => {
        greetingBuilds += 1;
        return "hello";
      },
      shout: (own: Container<ITestServices>): string => own.resolve("greeting").toUpperCase(),
    });

    expect(container.resolve("shout")).toBe("HELLO");
    expect(container.resolve("greeting")).toBe("hello");
    expect(container.resolve("greeting")).toBe("hello");
    expect(greetingBuilds).toBe(1);
  });
});
