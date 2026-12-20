import { describe, expect, it } from "vitest";
import {
  buildToolboxItems,
  compileDivisionsToMini,
  compileSectionsToMini,
  createBarDivisions,
  createBlockFromToken,
  mergeDivisions,
  parseMiniToSections,
  setDivisionSteps,
  splitDivision,
} from "@/audio/pattern-builder/grid-compiler";

describe("Grid-Slot Pattern Studio bar builder", () => {
  it("compiles sparse multi-density beat divisions into minimal Strudel mini-notation without manual rest spam", () => {
    // 4-beat bar: Beat 1 (1): bd, Beat 2 (1): sd, Beat 3 (2): [~, bd], Beat 4 (1): sd
    const divs = createBarDivisions(4, 1);
    divs[0].slots[0] = createBlockFromToken("bd", "drums");
    divs[1].slots[0] = createBlockFromToken("sd", "drums");
    divs[2] = setDivisionSteps(divs[2], 2);
    divs[2].slots[1] = createBlockFromToken("bd", "drums");
    divs[3].slots[0] = createBlockFromToken("sd", "drums");

    expect(compileDivisionsToMini(divs)).toBe("bd sd [~ bd] sd");
  });

  it("preserves placed nodes when resizing local division density", () => {
    let div = createBarDivisions(1, 2)[0];
    div.slots[0] = createBlockFromToken("bd", "drums");
    div.slots[1] = createBlockFromToken("sd", "drums");

    div = setDivisionSteps(div, 4);
    expect(div.steps).toBe(4);
    expect(div.slots[0]?.token).toBe("bd");
    expect(div.slots[2]?.token).toBe("sd");
    expect(compileDivisionsToMini([div])).toBe("[bd ~ sd ~]");
  });

  it("supports splitting and merging bar sub-sections with accurate beat weights", () => {
    const divs = createBarDivisions(2, 1);
    divs[0].slots[0] = createBlockFromToken("d4", "notes");
    divs[1].slots[0] = createBlockFromToken("a4", "notes");

    const split = splitDivision(divs, 0);
    expect(split).toHaveLength(3);
    expect(split[0].weight).toBe(0.5);
    expect(split[2].weight).toBe(1);
    expect(compileDivisionsToMini(split)).toBe("d4 ~ a4@2");

    const merged = mergeDivisions(split, 0);
    expect(merged).toHaveLength(2);
    expect(merged[0].weight).toBe(1);
    expect(compileDivisionsToMini(merged)).toBe("[d4 ~] a4");
  });

  it("parses and round-trips alternating chord bars and stacked drum lanes", () => {
    const chords = "<[d3,f3,a3,c4] [c3,e3,g3,b3]>";
    const chordSections = parseMiniToSections(chords, "notes");
    expect(chordSections).toHaveLength(2);
    expect(compileSectionsToMini(chordSections)).toBe(chords);

    const drums = "bd ~ [~ bd] ~, ~ sd ~ [~ sd]";
    const drumSections = parseMiniToSections(drums, "drums");
    expect(drumSections).toHaveLength(2);
    expect(compileSectionsToMini(drumSections)).toBe(drums);

    // Multi-beat alternating bars wrap each bar cleanly inside <...>
    const multiBeatBars = "<[d4 f4 a4 c5] [e4 g4 b4 d5]>";
    const multiSections = parseMiniToSections(multiBeatBars, "notes");
    expect(multiSections).toHaveLength(2);
    expect(compileSectionsToMini(multiSections)).toBe(multiBeatBars);
  });

  it("exposes custom one-shot samples inside drum toolbox", () => {
    const items = buildToolboxItems("drums", "D Dorian", {
      schemaVersion: 1,
      samples: [
        { id: "anvil_hit", label: "Anvil Hit", file: "anvil.wav", kind: "oneshot" },
        { id: "flute_c4", label: "Flute", file: "flute.ogg", kind: "chromatic", rootNote: "c4" },
      ],
    });
    expect(items.some((i) => i.token === "anvil_hit")).toBe(true);
    expect(items.some((i) => i.token === "flute_c4")).toBe(false);
  });
});
