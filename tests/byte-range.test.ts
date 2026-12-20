import { describe, expect, it } from "vitest";
import { parseByteRange } from "../electron/services/byte-range";

describe("parseByteRange", () => {
  it("parses explicit start-end ranges", () => {
    expect(parseByteRange("bytes=0-3", 10)).toEqual({ start: 0, end: 3 });
    expect(parseByteRange("bytes=4-99", 10)).toEqual({ start: 4, end: 9 });
  });

  it("parses open-ended ranges", () => {
    expect(parseByteRange("bytes=6-", 10)).toEqual({ start: 6, end: 9 });
  });

  it("parses suffix byte ranges relative to file end", () => {
    expect(parseByteRange("bytes=-4", 10)).toEqual({ start: 6, end: 9 });
    expect(parseByteRange("bytes=-25", 10)).toEqual({ start: 0, end: 9 });
  });

  it("rejects invalid or unsatisfiable ranges", () => {
    expect(parseByteRange("bytes=-0", 10)).toBeNull();
    expect(parseByteRange("bytes=-", 10)).toBeNull();
    expect(parseByteRange("bytes=10-12", 10)).toBeNull();
    expect(parseByteRange("bytes=8-3", 10)).toBeNull();
    expect(parseByteRange("bytes=0-1", 0)).toBeNull();
  });
});
