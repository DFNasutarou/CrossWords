// 文中画像（指示文・カギ文に差し込む画像）。デスクトップ版 app/lib/crosswordlib/inline_images.py と同じ形式。
// 画像本体はプロジェクトフォルダの picture/inline/ に置き、data.json には ID・相対パス・元サイズだけを持つ。
import { getTextContent, setTextContent, type TextRef } from "./display";
import { getPlainText, type ProjectData, type ProjectDocument, type TextContent } from "./project";

export const INLINE_IMAGES_KEY = "inline_images";
export const MIN_DISPLAY_SIZE = 8;
export const MAX_DISPLAY_SIZE = 800;
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".bmp", ".gif", ".webp"];

export type ImageBlackout = "none" | "opaque" | "all";

export const BLACKOUT_LABELS: Record<ImageBlackout, string> = {
  none: "黒塗りなし",
  opaque: "透明部分以外を黒塗り",
  all: "全体を黒塗り",
};

export type InlineImage = {
  id: string;
  asset_id: string;
  position: number;
  width: number;
  height: number;
  blackout: ImageBlackout;
  line_break: boolean;
};

export type ImageAsset = {
  name: string;
  path: string;
  mime_type: string;
  width: number;
  height: number;
};

export function clampDisplaySize(value: unknown): number {
  return Math.min(MAX_DISPLAY_SIZE, Math.max(MIN_DISPLAY_SIZE, Math.floor(Number(value) || 80)));
}

function isImagesObject(value: unknown): value is { inline_images: unknown[] } {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value) && Array.isArray((value as Record<string, unknown>)[INLINE_IMAGES_KEY]);
}

// 文に差し込まれた画像（挿入位置順）
export function getInlineImages(content: unknown, textLength = Number.MAX_SAFE_INTEGER): InlineImage[] {
  if (!Array.isArray(content)) return [];
  const found = content.slice(1).find(isImagesObject);
  if (!found) return [];
  return (found.inline_images as Record<string, unknown>[])
    .filter((image) => image && typeof image === "object" && String(image.asset_id ?? "").trim() !== "")
    .map((image) => ({
      id: String(image.id ?? ""),
      asset_id: String(image.asset_id),
      position: Math.min(Math.max(0, Math.floor(Number(image.position) || 0)), textLength),
      width: clampDisplaySize(image.width),
      height: clampDisplaySize(image.height),
      blackout: (["none", "opaque", "all"].includes(String(image.blackout)) ? image.blackout : "none") as ImageBlackout,
      line_break: Boolean(image.line_break),
    }))
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

// 文の画像指定を置き換える。空なら指定ごと消す（デスクトップ版 pack_text_content と同じ）
function withImages(content: TextContent, images: InlineImage[]): TextContent {
  const base: TextContent = Array.isArray(content) && content.length > 0 ? content.filter((value) => !isImagesObject(value)) : [getPlainText(content)];
  if (images.length > 0) {
    const sorted = [...images].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
    base.push({ [INLINE_IMAGES_KEY]: sorted.map((image) => ({ ...image })) });
  }
  return base;
}

function updateImages(document: ProjectDocument, ref: TextRef, update: (images: InlineImage[]) => InlineImage[]): ProjectDocument {
  const content = getTextContent(document.data, ref);
  const next = structuredClone(document);
  setTextContent(next.data, ref, withImages(structuredClone(content), update(getInlineImages(content))));
  return next;
}

export function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

export function insertInlineImage(
  document: ProjectDocument,
  ref: TextRef,
  image: Omit<InlineImage, "id"> & { id?: string },
): ProjectDocument {
  const length = Array.from(getPlainText(getTextContent(document.data, ref))).length;
  const entry: InlineImage = {
    ...image,
    id: image.id ?? newId(),
    position: Math.min(Math.max(0, Math.floor(image.position)), length),
    width: clampDisplaySize(image.width),
    height: clampDisplaySize(image.height),
  };
  return updateImages(document, ref, (images) => [...images, entry]);
}

export function updateInlineImage(
  document: ProjectDocument,
  ref: TextRef,
  id: string,
  patch: Partial<Omit<InlineImage, "id" | "asset_id">>,
): ProjectDocument {
  const length = Array.from(getPlainText(getTextContent(document.data, ref))).length;
  return updateImages(document, ref, (images) =>
    images.map((image) => {
      if (image.id !== id) return image;
      const merged = { ...image, ...patch };
      return {
        ...merged,
        position: Math.min(Math.max(0, Math.floor(merged.position)), length),
        width: clampDisplaySize(merged.width),
        height: clampDisplaySize(merged.height),
      };
    }),
  );
}

export function removeInlineImage(document: ProjectDocument, ref: TextRef, id: string): ProjectDocument {
  return updateImages(document, ref, (images) => images.filter((image) => image.id !== id));
}

// 画像を差し込める文（指示文・見出し・表示中のカギ番号とカギ文）
export function imageTargets(data: ProjectData): { ref: TextRef; label: string }[] {
  const targets: { ref: TextRef; label: string }[] = [{ ref: { kind: "title" }, label: "指示文" }];
  targets.push({ ref: { kind: "heading", which: "row_title" }, label: "見出し（タテ）" });
  targets.push({ ref: { kind: "heading", which: "col_title" }, label: "見出し（ヨコ）" });
  for (const [direction, name] of [
    ["row_key", "タテ"],
    ["col_key", "ヨコ"],
  ] as const) {
    data.key[direction].forEach((key, index) => {
      const number = getPlainText(key.key_name);
      if (number === "") return;
      targets.push({ ref: { kind: "key", direction, index, field: "text" }, label: `${name}${number}のカギ文` });
    });
  }
  return targets;
}

// 文中画像を使っている箇所の一覧
export function imageUsages(data: ProjectData): { ref: TextRef; image: InlineImage }[] {
  const refs: TextRef[] = [{ kind: "title" }, { kind: "heading", which: "row_title" }, { kind: "heading", which: "col_title" }];
  for (const direction of ["row_key", "col_key"] as const) {
    data.key[direction].forEach((_, index) => {
      refs.push({ kind: "key", direction, index, field: "key_name" });
      refs.push({ kind: "key", direction, index, field: "text" });
    });
  }
  return refs.flatMap((ref) => getInlineImages(getTextContent(data, ref)).map((image) => ({ ref, image })));
}

export function getImageAssets(data: ProjectData): Record<string, ImageAsset> {
  const assets: Record<string, ImageAsset> = {};
  for (const [id, value] of Object.entries(data.image_assets ?? {})) {
    if (!value || typeof value !== "object") continue;
    const record = value as Record<string, unknown>;
    if (typeof record.path !== "string" || !record.path.trim()) continue;
    assets[id] = {
      name: String(record.name ?? "画像"),
      path: record.path.replace(/\\/g, "/"),
      mime_type: String(record.mime_type ?? "image/png"),
      width: Math.max(1, Math.floor(Number(record.width) || 80)),
      height: Math.max(1, Math.floor(Number(record.height) || 80)),
    };
  }
  return assets;
}

// デスクトップ版 make_asset_relative_path と同じ
export function makeAssetPath(fileName: string, assetId: string): string {
  const dot = fileName.lastIndexOf(".");
  let extension = dot >= 0 ? fileName.slice(dot).toLowerCase() : "";
  if (!IMAGE_EXTENSIONS.includes(extension)) extension = ".png";
  return `picture/inline/${assetId}${extension}`;
}

export function setImageAsset(document: ProjectDocument, assetId: string, asset: ImageAsset): ProjectDocument {
  const next = structuredClone(document);
  next.data.image_assets = { ...(next.data.image_assets ?? {}), [assetId]: asset };
  return next;
}

export function unusedAssetIds(data: ProjectData): string[] {
  const used = new Set(imageUsages(data).map(({ image }) => image.asset_id));
  return Object.keys(getImageAssets(data)).filter((id) => !used.has(id));
}

export function removeImageAssets(document: ProjectDocument, ids: string[]): ProjectDocument {
  const next = structuredClone(document);
  const assets = { ...(next.data.image_assets ?? {}) };
  for (const id of ids) delete assets[id];
  next.data.image_assets = assets;
  return next;
}

// 画像の元サイズから、指定した高さに合わせた表示サイズを出す
export function fitSize(asset: { width: number; height: number }, height: number): { width: number; height: number } {
  const h = clampDisplaySize(height);
  return { width: clampDisplaySize(Math.round((asset.width * h) / asset.height)), height: h };
}
