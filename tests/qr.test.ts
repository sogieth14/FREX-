import { describe, expect, it } from "vitest";
import { formatBits, qrMatrix, rsRemainder } from "@/lib/qr";

describe("QR encoder", () => {
  it("computes Reed-Solomon codewords for the standard HELLO WORLD 1-M example", () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(rsRemainder(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it("matches the format-bit table for level M", () => {
    expect(formatBits(0).toString(2).padStart(15, "0")).toBe("101010000010010");
    expect(formatBits(5).toString(2).padStart(15, "0")).toBe("100000011001110");
  });

  it("builds a version 3 symbol for the FREX link, with finders and readable format bits", () => {
    const m = qrMatrix("https://first-responder-mu.vercel.app/get");
    expect(m.length).toBe(29);
    for (const [cx, cy] of [[3, 3], [25, 3], [3, 25]]) {
      expect(m[cy][cx]).toBe(true); // finder centre
      expect(m[cy][cx + 2]).toBe(false); // light ring
      expect(m[cy][cx + 3]).toBe(true); // dark ring
    }
    // Read the first copy of the format bits back and check it is a valid level-M word.
    let f = 0;
    const read = (y: number, x: number, i: number) => (f |= (m[y][x] ? 1 : 0) << i);
    for (let i = 0; i <= 5; i++) read(i, 8, i);
    read(7, 8, 6);
    read(8, 8, 7);
    read(8, 7, 8);
    for (let i = 9; i < 15; i++) read(8, 14 - i, i);
    const masks = [0, 1, 2, 3, 4, 5, 6, 7].filter((k) => formatBits(k) === f);
    expect(masks.length).toBe(1);
  });
});
