import { describe, expect, it } from "vitest";
import { cidFromSdfUrl } from "@/lib/chemistry/threedmolClient";

describe("адрес SDF → CID", () => {
  it("понимает record/SDF у PubChem", () => {
    expect(cidFromSdfUrl("https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/5793/record/SDF?record_type=3d")).toBe(5793);
  });

  it("понимает короткую форму cid/<n>", () => {
    expect(cidFromSdfUrl("https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/2244/PNG")).toBe(2244);
  });

  it("не выдумывает cid из постороннего адреса", () => {
    expect(cidFromSdfUrl("https://example.test/files/mol.sdf")).toBeNull();
    expect(cidFromSdfUrl("")).toBeNull();
  });
});
