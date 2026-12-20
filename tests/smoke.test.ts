import { describe, expect, it } from "vitest";
import { HELP_DOCS } from "@/data/help-docs";
import { cn } from "@/lib/utils";

describe("Phase 0 scaffold smoke tests", () => {
  it("merges Tailwind classes cleanly via cn", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });

  it("exposes game-agnostic help docs", () => {
    expect(HELP_DOCS.gain.strudelTag).toBe(".gain()");
    expect(HELP_DOCS.lpf.strudelTag).toBe(".lpf()");
  });
});
