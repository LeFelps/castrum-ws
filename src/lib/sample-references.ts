import type { SavedCustomPattern, TrackDocument } from "../types/track";

export function sampleReference(
  sampleId: string,
  tracks: TrackDocument[],
  patterns: SavedCustomPattern[],
): string | undefined {
  const uses = (value: string) => value.split(/[^a-zA-Z0-9_-]+/).includes(sampleId);
  const track = tracks.find((t) =>
    t.layers.some(
      (layer) =>
        layer.instrument === sampleId ||
        uses(layer.pattern) ||
        uses(layer.customCode) ||
        uses(JSON.stringify(layer.savedModePatterns ?? {})),
    ),
  );
  return track?.title ?? patterns.find((p) => uses(p.pattern))?.name;
}
