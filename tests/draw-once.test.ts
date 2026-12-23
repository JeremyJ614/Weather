import { describe, expect, it } from "vitest";
import { drawOnce } from "@/features/tv/drawOnce";

/** A map library's drawing loop, one animation frame at a time. */
function fakeMap() {
  let asked = false;
  const map = {
    drawn: 0,
    triggerRepaint() {
      asked = true;
    },
    _render() {
      map.drawn++;
      return map;
    },
    /** The browser runs the animation frame the map asked for. */
    frame() {
      if (!asked) return;
      asked = false;
      map._render();
    },
    asked: () => asked,
  };
  return map;
}

describe("drawOnce (one drawing of the map for each frame of a file)", () => {
  it("draws after the page has moved everything, not while its clock steps", () => {
    const m = fakeMap();
    const o = drawOnce(m, () => ({ kept: m.drawn, news: false }));
    m.triggerRepaint();
    o.step();
    m.frame();
    expect(m.drawn).toBe(0);
    o.open();
    m.frame();
    expect(m.drawn).toBe(1);
  });
  it("leaves out more drawings of the same moment and makes one at the next", () => {
    const m = fakeMap();
    const o = drawOnce(m, () => ({ kept: m.drawn, news: false }));
    for (let n = 1; n <= 5; n++) {
      o.step();
      m.frame();
      o.open();
      for (let k = 0; k < 4; k++) {
        m.triggerRepaint();
        m.frame();
      }
      expect(m.drawn).toBe(n);
    }
  });
  it("draws the moment again when tiles came in after it was drawn", () => {
    const m = fakeMap();
    let news = false;
    const o = drawOnce(m, () => ({ kept: m.drawn, news }));
    o.step();
    o.open();
    m.triggerRepaint();
    m.frame();
    o.settled();
    news = true;
    m.triggerRepaint();
    m.frame();
    expect(m.drawn).toBe(2);
  });
  it("waits for all of a frame's tiles, then draws them once", () => {
    const m = fakeMap();
    let news = false;
    const o = drawOnce(m, () => ({ kept: m.drawn, news }));
    o.step();
    o.open();
    m.triggerRepaint();
    m.frame();
    for (let tile = 0; tile < 30; tile++) {
      news = true;
      m.triggerRepaint();
      m.frame();
    }
    expect(m.drawn).toBe(1);
    o.settled();
    m.frame();
    expect(m.drawn).toBe(2);
  });
  it("makes no second drawing when no tile came in", () => {
    const m = fakeMap();
    const o = drawOnce(m, () => ({ kept: m.drawn, news: false }));
    o.step();
    o.open();
    for (let k = 0; k < 3; k++) {
      m.triggerRepaint();
      m.frame();
    }
    o.settled();
    m.frame();
    expect(m.drawn).toBe(1);
  });
  it("a map that asked for nothing is not drawn", () => {
    const m = fakeMap();
    const o = drawOnce(m, () => ({ kept: m.drawn, news: false }));
    o.step();
    o.open();
    m.frame();
    expect(m.drawn).toBe(0);
  });
  it("hands the map back as it was, with the drawing it still owes", () => {
    const m = fakeMap();
    const own = m._render;
    const o = drawOnce(m, () => ({ kept: m.drawn, news: false }));
    o.step();
    m.triggerRepaint();
    m.frame();
    o.end();
    expect(m._render).toBe(own);
    m.frame();
    expect(m.drawn).toBe(1);
  });
  it("does nothing to a map it does not know how to hold", () => {
    const m = { triggerRepaint: () => {} };
    const o = drawOnce(m, () => ({ kept: 0, news: false }));
    o.step();
    o.open();
    o.end();
    expect("_render" in m).toBe(false);
  });
});
