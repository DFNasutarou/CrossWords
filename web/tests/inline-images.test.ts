import { describe, expect, it } from "vitest";
import {
  fitSize,
  getInlineImages,
  imageUsages,
  insertInlineImage,
  makeAssetPath,
  removeImageAssets,
  removeInlineImage,
  setImageAsset,
  unusedAssetIds,
  updateInlineImage,
} from "../src/model/inline-images";
import { addSquare } from "../src/model/display";
import { makeNewProject, serializeProject } from "../src/model/project";

const asset = { name: "a.png", path: "picture/inline/x.png", mime_type: "image/png", width: 200, height: 100 };
const title = { kind: "title" as const };
const base = { asset_id: "x", position: 1, width: 80, height: 40, blackout: "none" as const, line_break: false };

describe("文中画像", () => {
  it("保存先はデスクトップ版と同じ picture/inline/<ID><拡張子>", () => {
    expect(makeAssetPath("写真.JPG", "abc")).toBe("picture/inline/abc.jpg");
    expect(makeAssetPath("noext", "abc")).toBe("picture/inline/abc.png");
    expect(makeAssetPath("a.svg", "abc")).toBe("picture/inline/abc.png");
  });

  it("差し込むと文の最後に画像指定が付き、黒塗りはその前に入る", () => {
    let document = setImageAsset(makeNewProject(), "x", asset);
    document = insertInlineImage(document, title, { ...base, id: "i1" });
    document = addSquare(document, title, [[0, 10], [0, 10]]);
    expect(document.data.title_text).toEqual(["指示文", [[0, 10], [0, 10]], { inline_images: [{ ...base, id: "i1" }] }]);
    expect(JSON.parse(serializeProject(document)).data.image_assets.x).toEqual(asset);
  });

  it("位置は文の長さに収め、サイズは 8～800 に収める", () => {
    const document = insertInlineImage(makeNewProject(), title, { ...base, id: "i1", position: 99, width: 2000, height: 1 });
    expect(getInlineImages(document.data.title_text)[0]).toMatchObject({ position: 3, width: 800, height: 8 });
  });

  it("更新・削除できる。最後の1つを外すと画像指定ごと消える", () => {
    let document = insertInlineImage(makeNewProject(), title, { ...base, id: "i1" });
    document = updateInlineImage(document, title, "i1", { blackout: "all", line_break: true, position: 0 });
    expect(getInlineImages(document.data.title_text)[0]).toMatchObject({ blackout: "all", line_break: true, position: 0 });
    document = removeInlineImage(document, title, "i1");
    expect(document.data.title_text).toEqual(["指示文"]);
  });

  it("使われていない画像を見つけて登録から外せる", () => {
    let document = setImageAsset(setImageAsset(makeNewProject(), "x", asset), "y", { ...asset, path: "picture/inline/y.png" });
    document = insertInlineImage(document, { kind: "key", direction: "row_key", index: 0, field: "text" }, { ...base, id: "i1" });
    expect(imageUsages(document.data).length).toBe(1);
    expect(unusedAssetIds(document.data)).toEqual(["y"]);
    expect(Object.keys(removeImageAssets(document, ["y"]).data.image_assets ?? {})).toEqual(["x"]);
  });

  it("高さに合わせて縦横比を保った幅を出す", () => {
    expect(fitSize(asset, 40)).toEqual({ width: 80, height: 40 });
  });
});
