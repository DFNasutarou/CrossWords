import { describe, expect, it } from "vitest";
import {
  CELL_BLACK,
  applyBlackGrid,
  clearBoardAndKeys,
  getFinalAnswer,
  getFinalMarks,
  makeNewProject,
  markLabel,
  resizeBoard,
  serializeProject,
  parseProjectJson,
  toggleFinalMark,
  updateCells,
} from "../src/model/project";
import { toggleTranspose } from "../src/model/display";

describe("最終回答の記号", () => {
  it("記号は A～Z の後 AA, AB… と続く", () => {
    expect([0, 1, 25, 26, 27, 51, 52].map(markLabel)).toEqual(["A", "B", "Z", "AA", "AB", "AZ", "BA"]);
  });

  it("クリックした順に付き、外すと後ろが詰まる", () => {
    let document = makeNewProject(4);
    document.data.cell.grid_data[0][0].charactor = "か";
    document.data.cell.grid_data[1][1].charactor = "き";
    document.data.cell.grid_data[2][2].charactor = "く";
    document = toggleFinalMark(document, 1, 1);
    document = toggleFinalMark(document, 0, 0);
    document = toggleFinalMark(document, 2, 2);
    expect(getFinalAnswer(document.data)).toEqual([
      { label: "A", char: "き" },
      { label: "B", char: "か" },
      { label: "C", char: "く" },
    ]);
    document = toggleFinalMark(document, 0, 0);
    expect(getFinalAnswer(document.data).map((a) => a.label + a.char)).toEqual(["Aき", "Bく"]);
  });

  it("黒マスには付かず、黒マスになったマスや盤の外の記号は外れる", () => {
    let document = makeNewProject(5);
    document = updateCells(document, [{ row: 0, col: 1, update: { state: CELL_BLACK } }]);
    expect(toggleFinalMark(document, 0, 1)).toBe(document);
    document = toggleFinalMark(document, 0, 0);
    document = toggleFinalMark(document, 4, 4);
    document = toggleFinalMark(document, 1, 1);
    document = updateCells(document, [{ row: 0, col: 0, update: { state: CELL_BLACK } }]);
    expect(getFinalMarks(document.data)).toEqual([[4, 4], [1, 1]]);
    document = resizeBoard(document, 4);
    expect(getFinalMarks(document.data)).toEqual([[1, 1]]);
    const grid = Array.from({ length: 4 }, (_, r) => Array.from({ length: 4 }, (_, c) => (r === 1 && c === 1 ? 1 : 0)));
    expect(getFinalMarks(applyBlackGrid(document, grid, "top_priority").data)).toEqual([]);
    expect(getFinalMarks(clearBoardAndKeys(toggleFinalMark(makeNewProject(4), 0, 0)).data)).toEqual([]);
  });

  it("転置表示でも同じマスに付き、保存して読み直しても残る", () => {
    let document = toggleTranspose(makeNewProject(4));
    document = toggleFinalMark(document, 0, 2); // 画面上 (0,2) = データ上 (2,0)
    expect(getFinalMarks(document.data)).toEqual([[2, 0]]);
    expect(getFinalMarks(parseProjectJson(serializeProject(document)).data)).toEqual([[2, 0]]);
  });
});

describe("最終回答の記号の書式", () => {
  it("既定は黒・マスの 20%。色と大きさを変えて保存できる", async () => {
    const { getFormat, setFormat } = await import("../src/model/display");
    const document = makeNewProject(4);
    expect(getFormat(document.data, "format_final_mark")).toMatchObject({ size: 20, color: "#000000" });
    const next = setFormat(document, "format_final_mark", { color: "#ff0000", size: 30 });
    const saved = parseProjectJson(serializeProject(next));
    expect(getFormat(saved.data, "format_final_mark")).toMatchObject({ size: 30, color: "#ff0000" });
  });
});
