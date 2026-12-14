import { describe, expect, it } from "vitest";

import { formatClock, StudyTimer } from "./study-timer";

describe("StudyTimer", (): void => {
  it("counts while running and keeps time when paused", (): void => {
    const running = StudyTimer.idle().start(1000);
    expect(running.running).toBe(true);
    expect(running.elapsedMs(4000)).toBe(3000);
    const paused = running.pause(4000);
    expect(paused.running).toBe(false);
    expect(paused.elapsedMs(99_000)).toBe(3000);
    expect(paused.start(10_000).elapsedMs(12_000)).toBe(5000);
  });

  it("ignores a second start and resets to zero", (): void => {
    const running = StudyTimer.idle().start(0);
    expect(running.start(500)).toBe(running);
    expect(running.reset().elapsedMs(9000)).toBe(0);
    expect(running.hasTime(1)).toBe(true);
    expect(StudyTimer.idle().hasTime(1)).toBe(false);
  });
});

describe("formatClock", (): void => {
  it("formats minutes and hours", (): void => {
    expect(formatClock(65_000, "en-IN")).toBe("01:05");
    expect(formatClock(3_725_000, "en-IN")).toBe("1:02:05");
  });

  it("uses Devanagari digits for hi-IN when the runtime supports them", (): void => {
    const text = formatClock(65_000, "hi-IN");
    expect(text).toMatch(/^[0-9०-९]{2}:[0-9०-९]{2}$/u);
  });
});
