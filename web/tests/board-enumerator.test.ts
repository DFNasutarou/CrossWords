import { describe, expect, it } from "vitest";
import {
  BLACK,
  BoardEnumerationError,
  boardRulesValid,
  clueNumbers,
  enumerateBoards,
  noIsolatedWhiteCells,
  normalizeCluePattern,
  parseCluePatternText,
  patternMatches,
  pointSymmetric,
  sizeCanMatch,
} from "../src/model/board-enumerator";

const toRows = (grid: number[][]) =>
  grid.map((row) => row.reduce((mask, cell, col) => (cell === BLACK ? mask | (1 << col) : mask), 0));

describe("カギ番号の入力", () => {
  it("黒塗りの記号を不明として扱う", () => {
    expect(normalizeCluePattern(["1", "黒", "?", 5])).toEqual([1, null, null, 5]);
  });

  it("カンマ・空白・改行で区切れる（全角数字も可）", () => {
    expect(parseCluePatternText("1, 黒  4\n５")).toEqual([1, null, 4, 5]);
  });

  it("黒塗り数と矛盾する番号は受け付けない", () => {
    expect(() => normalizeCluePattern([1, null, null, 3])).toThrow(BoardEnumerationError);
    expect(() => parseCluePatternText("1 あ")).toThrow(BoardEnumerationError);
  });

  it("不明な番号はどの値とも一致する", () => {
    expect(patternMatches([1, null, null, 5], [1, 2, 4, 5])).toBe(true);
    expect(patternMatches([1, null, null, 5], [1, 2, 4, 6])).toBe(false);
  });
});

describe("盤面の規則", () => {
  it("黒マスの隣接と1文字のカギを禁止する", () => {
    expect(boardRulesValid([0b0011, 0, 0, 0b1100], 4)).toBe(false);
    expect(boardRulesValid([0b0100, 0, 0, 0b0010], 4)).toBe(false);
    expect(pointSymmetric([0b0001, 0b0100, 0b0010, 0b1000], 4)).toBe(true);
  });

  it("サイズの偶奇でカギ数を事前に絞る", () => {
    expect(sizeCanMatch(4, 3, 4)).toBe(false);
    expect(sizeCanMatch(4, 4, 3)).toBe(false);
    expect(sizeCanMatch(5, 4, 5)).toBe(false);
  });

  it("採番方式で番号の並びが変わる", () => {
    const rows = [0b0001, 0b0100, 0b0010, 0b1000];
    expect(clueNumbers(rows, 4, "top_priority")).not.toEqual(clueNumbers(rows, 4, "left_priority"));
  });

  it("縦横どちらにも属さない孤立マスは不可", () => {
    expect(noIsolatedWhiteCells([0b1010, 0b0100, 0, 0], 4)).toBe(false);
    expect(noIsolatedWhiteCells([0b1010, 0, 0, 0], 4)).toBe(true);
  });
});

describe("盤面の列挙", () => {
  it("4×4 の候補はすべて規則を満たし重複しない", () => {
    const outcome = enumerateBoards([null, null, null, null], [null, null, null, null], { sizes: [4] });
    expect(outcome.results.length).toBe(4);
    expect(new Set(outcome.results.map((c) => JSON.stringify(c.grid))).size).toBe(4);
    for (const candidate of outcome.results) expect(boardRulesValid(toRows(candidate.grid), 4)).toBe(true);
  });

  it("番号が合わない採番方式は候補から外れる", () => {
    const outcome = enumerateBoards([1, 2, 3, 4], [1, 5, 6, 7], { sizes: [4] });
    const allWhite = outcome.results.find((c) => c.grid.every((row) => row.every((cell) => cell === 0)))!;
    expect(allWhite.numberings.map((m) => m.mode)).toEqual(["top_priority"]);
  });

  it("奇数盤の中央はカギ数の偶奇で白黒が決まる", () => {
    expect(enumerateBoards(Array(5).fill(null), Array(5).fill(null), { sizes: [5], limit: 1 }).results[0].grid[2][2]).toBe(0);
    expect(enumerateBoards(Array(6).fill(null), Array(6).fill(null), { sizes: [5], limit: 1 }).results[0].grid[2][2]).toBe(BLACK);
  });

  it("クロスしない1文字マスを許すと解が見つかる", () => {
    expect(enumerateBoards([1, 2, 3, 6], [1, 4, 5, 7], { sizes: [4] }).results.length).toBe(0);
    const relaxed = enumerateBoards([1, 2, 3, 6], [1, 4, 5, 7], { sizes: [4], allowUncheckedCells: true });
    expect(relaxed.results.length).toBeGreaterThan(0);
    expect(relaxed.results[0].numberings[0]).toMatchObject({ vertical: [1, 2, 3, 6], horizontal: [1, 4, 5, 7] });
  });

  it("点対称なしでも探索できる", () => {
    const outcome = enumerateBoards([1, 2, 3, 5, 7, 9], [1, 4, 5, 6, 7, 8, 10], {
      sizes: [5],
      requirePointSymmetry: false,
      allowUncheckedCells: true,
      limit: 1,
    });
    expect(outcome.results.length).toBe(1);
  });

  it("save/nasu の実盤面をカギ番号から復元できる", () => {
    const board = [
      [0, 1, 0, 0, 0, 0],
      [0, 0, 1, 0, 0, 1],
      [0, 0, 0, 0, 1, 0],
      [0, 1, 0, 0, 0, 0],
      [1, 0, 0, 1, 0, 0],
      [0, 0, 0, 0, 1, 0],
    ];
    const outcome = enumerateBoards([1, 3, 4, 6, 9, 10, 12, 13], [2, 5, 7, 8, 11, 13, 14, 15], {
      sizes: [6],
      modes: ["top_priority"],
      allowUncheckedCells: true,
    });
    expect(outcome.results.map((c) => c.grid)).toContainEqual(board);
  });

  it("件数の上限で打ち切る", () => {
    const outcome = enumerateBoards([null, null, null, null], [null, null, null, null], { sizes: [4], limit: 1 });
    expect(outcome.results.length).toBe(1);
    expect(outcome.truncated).toBe(true);
  });

  it("中断できる", () => {
    const outcome = enumerateBoards(Array(10).fill(null), Array(10).fill(null), { isCancelled: () => true });
    expect(outcome.cancelled).toBe(true);
  });
});

describe("盤面との連携", () => {
  it("カギ欄から番号を読み、黒塗りされた番号は不明にする", async () => {
    const { readFileSync } = await import("node:fs");
    const { getCluePatterns, parseProjectJson } = await import("../src/model/project");
    const document = parseProjectJson(readFileSync(new URL("../../save/nasu/data.json", import.meta.url), "utf-8"));
    const patterns = getCluePatterns(document.data);
    expect(patterns.vertical.length).toBe(8);
    expect(patterns.horizontal.length).toBe(8);
  });

  it("列挙結果を反映すると黒マスの文字は消え、白マスの文字と二重マスは残る", async () => {
    const { applyBlackGrid, makeNewProject, CELL_BLACK, CELL_DOUBLE } = await import("../src/model/project");
    const document = makeNewProject(4);
    document.data.cell.grid_data[0][0] = { state: CELL_DOUBLE, charactor: "あ" };
    document.data.cell.grid_data[0][1] = { state: 0, charactor: "い" };
    const grid = [
      [0, 1, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 1, 0],
    ];
    const next = applyBlackGrid(document, grid, "left_priority");
    expect(next.data.cell.grid_data[0][0]).toEqual({ state: CELL_DOUBLE, charactor: "あ" });
    expect(next.data.cell.grid_data[0][1]).toEqual({ state: CELL_BLACK, charactor: "" });
    expect(next.data.cell.numbering_mode).toBe("left_priority");
    expect(document.data.cell.grid_data[0][1].charactor).toBe("い");
  });
});
