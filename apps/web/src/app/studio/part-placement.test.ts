import { describe, expect, it } from "vitest";
import {
  PART_DRAG_TYPE,
  decodePartDrag,
  dragCarriesPart,
  droppedPart,
  encodePartDrag,
  setActiveDrag,
} from "./part-placement";

describe("part drag data (untrusted: it can come from any page)", () => {
  it("round-trips a drawer drag", () => {
    const request = { type: "resistor", props: { resistance: 10_000 } };
    expect(decodePartDrag(encodePartDrag(request))).toEqual(request);
  });

  it("refuses junk, unknown parts and oversized data", () => {
    expect(decodePartDrag("")).toBeNull();
    expect(decodePartDrag("not json")).toBeNull();
    expect(decodePartDrag("[]")).toBeNull();
    expect(decodePartDrag(JSON.stringify({ type: "rocket" }))).toBeNull();
    expect(decodePartDrag(JSON.stringify({ type: 7 }))).toBeNull();
    expect(decodePartDrag(JSON.stringify({ type: "resistor", pad: "x".repeat(3_000) }))).toBeNull();
  });

  it("keeps only known properties with valid values", () => {
    expect(
      decodePartDrag(
        JSON.stringify({
          type: "resistor",
          props: { resistance: 220, __proto__x: 1, colour: "red" },
        }),
      ),
    ).toEqual({ type: "resistor", props: { resistance: 220 } });
    // An impossible value is dropped: the part gets its defaults instead.
    expect(decodePartDrag(JSON.stringify({ type: "resistor", props: { resistance: -5 } }))).toEqual(
      {
        type: "resistor",
      },
    );
    expect(
      decodePartDrag(JSON.stringify({ type: "resistor", props: { resistance: { $gt: 1 } } })),
    ).toEqual({ type: "resistor" });
  });
});

/** A drag's data as the browser hands it to a drop target. */
function transfer(data: Record<string, string>): DataTransfer {
  return {
    types: Object.keys(data),
    getData: (type: string) => data[type] ?? "",
  } as unknown as DataTransfer;
}

describe("dropping a part (Safari keeps only standard drag types, Day 31)", () => {
  const resistor = { type: "resistor" };

  it("reads the part from the drag data where the browser keeps it", () => {
    setActiveDrag(null);
    const data = transfer({ [PART_DRAG_TYPE]: encodePartDrag(resistor) });
    expect(dragCarriesPart(data)).toBe(true);
    expect(droppedPart(data)).toEqual(resistor);
  });

  it("falls back to the drag that started in the Parts list, once", () => {
    setActiveDrag(resistor);
    const data = transfer({ "text/plain": "Resistor" });
    expect(dragCarriesPart(data)).toBe(true);
    expect(droppedPart(data)).toEqual(resistor);
    // The drop ended the drag: a later drop from outside places nothing.
    expect(dragCarriesPart(data)).toBe(false);
    expect(droppedPart(data)).toBeNull();
  });

  it("ignores a drag from outside the page (a file, a link)", () => {
    setActiveDrag(null);
    const data = transfer({ Files: "", "text/uri-list": "https://example.com" });
    expect(dragCarriesPart(data)).toBe(false);
    expect(droppedPart(data)).toBeNull();
  });
});
