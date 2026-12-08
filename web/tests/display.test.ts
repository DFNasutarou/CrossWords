import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  addSquare,
  fineSquare,
  getFlag,
  getFormat,
  getSquares,
  normalizeColor,
  removeSquare,
  setFormat,
  snapSquare,
  toggleFlag,
  toggleKeySort,
  toggleTranspose,
} from "../src/model/display";
import { makeNewProject, parseProjectJson, serializeProject } from "../src/model/project";

const sample = readFileSync(new URL("../../save/nasu/data.json", import.meta.url), "utf-8");

describe("文字の黒塗り", () => {
  it("ドラッグ位置を文字単位の範囲にする（デスクトップ版と同じ）", () => {
    // 1文字20px、5文字。25px→65px は2文字目～4文字目
    expect(snapSquare(25, 65, 20, 5)).toEqual([[10, 40], [0, 10]]);
    // 逆方向のドラッグ
    expect(snapSquare(65, 25, 20, 5)).toEqual([[10, 40], [0, 10]]);
    // 範囲外は端の文字に寄せる
    expect(snapSquare(-10, 500, 20, 5)).toEqual([[0, 50], [0, 10]]);
  });

  it("黒塗りを追加すると文中画像の指定より前に入る", () => {
    const document = makeNewProject();
    const image = { inline_images: [{ id: "a", asset_id: "x", position: 0, width: 10, height: 10 }] };
    document.data.key.row_key[0].text = ["本文", image];
    const ref = { kind: "key" as const, direction: "row_key" as const, index: 0, field: "text" as const };
    const next = addSquare(document, ref, [[0, 10], [0, 10]]);
    expect(next.data.key.row_key[0].text).toEqual(["本文", [[0, 10], [0, 10]], image]);
    // 同じ範囲は重複して追加しない
    expect(addSquare(next, ref, [[0, 10], [0, 10]])).toBe(next);
  });

  it("指定した黒塗りだけを消す", () => {
    const document = parseProjectJson(sample);
    const ref = { kind: "key" as const, direction: "row_key" as const, index: 1, field: "text" as const };
    const before = getSquares(document.data.key.row_key[1].text);
    expect(before.length).toBe(6);
    const next = removeSquare(document, ref, 2);
    expect(getSquares(next.data.key.row_key[1].text)).toEqual([...before.slice(0, 2), ...before.slice(3)]);
  });

  it("指示文の黒塗りも扱える", () => {
    const next = addSquare(makeNewProject(), { kind: "title" }, [[0, 20], [0, 10]]);
    expect(next.data.title_text).toEqual(["指示文", [[0, 20], [0, 10]]]);
  });
});

describe("表示と書式", () => {
  it("表示ON/OFFは 0/1 で保存する", () => {
    const document = makeNewProject();
    expect(getFlag(document.data, "show_ans")).toBe(true);
    const next = toggleFlag(document, "show_ans");
    expect(next.data.world.show_ans).toBe(0);
  });

  it("不正な色（デスクトップ版の既定値 #0000000）は黒として扱う", () => {
    expect(normalizeColor("#0000000")).toBe("#000000");
    expect(normalizeColor("#FF0000")).toBe("#ff0000");
    expect(normalizeColor("f00")).toBe("#ff0000");
    expect(getFormat(makeNewProject().data, "format_title").color).toBe("#000000");
  });

  it("書式を変えても Web版で扱わない項目（スペース）は残る", () => {
    const document = parseProjectJson(sample);
    const next = setFormat(document, "format_title", { size: 30 });
    const saved = JSON.parse(serializeProject(next)).data.world.format_title;
    expect(saved).toEqual({ margin: [0, 0, 0, 0], space: 30, size: 30, width: 600, color: "#000000" });
  });

  it("盤の転置は盤とカギの見出しの両方を切り替える", () => {
    const next = toggleTranspose(makeNewProject());
    expect(next.data.cell.board_trans).toBe(1);
    expect(next.data.key.key_trans).toBe(1);
    expect(toggleKeySort(next).data.key.key_sort).toBe(1);
  });
});

describe("細かく黒塗り", () => {
  it("ドラッグした矩形を 1/10 文字・1/10 高さ単位にする", () => {
    // 1文字20px・5文字・高さ30px。10px→33px、0px→15px は x 5～17、y 0～5
    expect(fineSquare(10, 33, 0, 15, 20, 5, 30)).toEqual([[5, 17], [0, 5]]);
    // 逆方向・範囲外は端に寄せる
    expect(fineSquare(500, 90, 40, 18, 20, 5, 30)).toEqual([[45, 50], [6, 10]]);
  });

  it("幅か高さが 0 になる範囲は作らない", () => {
    expect(fineSquare(10, 10.5, 0, 30, 20, 5, 30)).toBeNull();
    expect(fineSquare(10, 50, 14, 15, 20, 5, 30)).toBeNull();
  });
});
