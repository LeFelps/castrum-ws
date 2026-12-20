export interface ByteRange {
  start: number;
  end: number;
}

export function parseByteRange(rangeHeader: string, fileSize: number): ByteRange | null {
  if (fileSize <= 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) return null;
  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return null;

  let start: number;
  let end: number;

  if (!startStr) {
    // Suffix byte range: bytes=-N means the last N bytes of the file
    const suffixLength = Number(endStr);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) return null;
    start = Math.max(0, fileSize - suffixLength);
    end = fileSize - 1;
  } else {
    start = Number(startStr);
    end = endStr ? Math.min(Number(endStr), fileSize - 1) : fileSize - 1;
  }

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    start > end ||
    end >= fileSize
  ) {
    return null;
  }

  return { start, end };
}
