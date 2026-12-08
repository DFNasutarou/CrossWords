// 仕上がり表示の設定（表示ON/OFF・書式）と、文字の黒塗りの編集。
// 値の意味と保存形式はデスクトップ版（WorldSetting / WidgetSetting / BlackOutText）に合わせる。
import {
  getPlainText,
  refreshNumbering,
  type KeyDirection,
  type ProjectData,
  type ProjectDocument,
  type TextContent,
} from "./project";

// ---------- 表示ON/OFF ----------

export type DisplayFlag =
  | "show_title"
  | "board_black"
  | "board_number"
  | "board_text"
  | "black"
  | "show_key"
  | "show_text"
  | "show_ans";

export const DISPLAY_FLAGS: { flag: DisplayFlag; label: string; hint?: string }[] = [
  { flag: "show_title", label: "指示文を表示" },
  { flag: "board_number", label: "盤の数字を表示" },
  { flag: "board_text", label: "盤の文字を表示" },
  { flag: "board_black", label: "盤を黒塗り", hint: "盤全体を黒で隠す" },
  { flag: "black", label: "文字の黒塗り", hint: "ONの間は文字をドラッグして黒塗りを指定できる" },
  { flag: "show_key", label: "カギ番号を表示" },
  { flag: "show_text", label: "カギ文を表示" },
  { flag: "show_ans", label: "答えを表示" },
];

export function getFlag(data: ProjectData, flag: DisplayFlag): boolean {
  return Boolean(Number(data.world[flag] ?? 0));
}

export function toggleFlag(document: ProjectDocument, flag: DisplayFlag): ProjectDocument {
  const next = structuredClone(document);
  next.data.world[flag] = getFlag(document.data, flag) ? 0 : 1;
  return next;
}

// ---------- 書式 ----------

export type FormatKey =
  | "format_title"
  | "format_key_title"
  | "format_key_set"
  | "format_key_text"
  | "format_key_answer"
  | "format_board"
  | "format_final_mark"; // 最終回答の記号（Web版で追加。size はマスに対する大きさ %）

export const FORMAT_SECTIONS: {
  key: FormatKey;
  label: string;
  sizeLabel: string;
  widthLabel: string | null;
  colorLabel?: string;
  noMargin?: boolean;
}[] = [
  { key: "format_title", label: "指示文", sizeLabel: "文字サイズ (pt)", widthLabel: "最小幅 (px)" },
  { key: "format_key_title", label: "見出し（タテ／ヨコのカギ）", sizeLabel: "文字サイズ (pt)", widthLabel: "最小幅 (px)" },
  { key: "format_key_set", label: "カギ番号", sizeLabel: "文字サイズ (pt)", widthLabel: "最小幅 (px)" },
  { key: "format_key_text", label: "カギ文", sizeLabel: "文字サイズ (pt)", widthLabel: "最小幅 (px)" },
  { key: "format_key_answer", label: "答え", sizeLabel: "文字サイズ (pt)", widthLabel: null },
  { key: "format_board", label: "盤", sizeLabel: "盤の大きさ (px)", widthLabel: null, colorLabel: "線と黒マスの色" },
  {
    key: "format_final_mark",
    label: "最終回答の記号",
    sizeLabel: "文字の大きさ（マスに対する %）",
    widthLabel: null,
    colorLabel: "記号の色",
    noMargin: true,
  },
];

export type Format = {
  margin: [number, number, number, number];
  size: number;
  width: number;
  color: string;
};

const DEFAULT_FORMATS: Record<FormatKey, Format> = {
  format_title: { margin: [0, 0, 0, 0], size: 60, width: 600, color: "#000000" },
  format_key_title: { margin: [0, 0, 0, 0], size: 20, width: 100, color: "#000000" },
  format_key_set: { margin: [0, 0, 0, 0], size: 16, width: 32, color: "#000000" },
  format_key_text: { margin: [0, 0, 0, 0], size: 16, width: 480, color: "#000000" },
  format_key_answer: { margin: [0, 0, 0, 0], size: 16, width: 96, color: "#000000" },
  format_board: { margin: [0, 0, 0, 0], size: 400, width: 400, color: "#000000" },
  format_final_mark: { margin: [0, 0, 0, 0], size: 20, width: 0, color: "#000000" },
};

// デスクトップ版の既定値は "#0000000"（7桁）のように色として不正なことがある。黒として扱う
export function normalizeColor(value: unknown): string {
  if (typeof value === "string") {
    const match = value.trim().match(/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i);
    if (match) {
      const hex = match[1].length === 3 ? match[1].replace(/./g, (c) => c + c) : match[1];
      return `#${hex.toLowerCase()}`;
    }
  }
  return "#000000";
}

function toNumber(value: unknown, fallback: number): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function getFormat(data: ProjectData, key: FormatKey): Format {
  const fallback = DEFAULT_FORMATS[key];
  const raw = data.world[key];
  const source = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const margin = Array.isArray(source.margin) && source.margin.length === 4
    ? (source.margin.map((value, index) => toNumber(value, fallback.margin[index])) as Format["margin"])
    : fallback.margin;
  return {
    margin,
    size: Math.max(1, toNumber(source.size, fallback.size)),
    width: Math.max(0, toNumber(source.width, fallback.width)),
    color: normalizeColor(source.color),
  };
}

export function setFormat(
  document: ProjectDocument,
  key: FormatKey,
  values: Partial<Format>,
): ProjectDocument {
  const next = structuredClone(document);
  const raw = next.data.world[key];
  const current = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  // 「スペース」など Web版で扱わない項目も残す
  next.data.world[key] = { ...DEFAULT_FORMATS[key], ...current, ...values };
  return next;
}

// ---------- 盤の転置・カギの入れ替え ----------

// デスクトップ版「盤の転置（縦横変換）」：盤の表示を転置し、カギの見出しも入れ替える
export function toggleTranspose(document: ProjectDocument): ProjectDocument {
  const next = structuredClone(document);
  next.data.cell.board_trans = next.data.cell.board_trans ? 0 : 1;
  next.data.key.key_trans = next.data.key.key_trans ? 0 : 1;
  return refreshNumbering(next);
}

// デスクトップ版「タテヨコカギ入れ替え」：タテとヨコの表示順を入れ替える
export function toggleKeySort(document: ProjectDocument): ProjectDocument {
  const next = structuredClone(document);
  next.data.key.key_sort = next.data.key.key_sort ? 0 : 1;
  return next;
}

// ---------- 文字の黒塗り ----------

// 黒塗り矩形: [[x1, x2], [y1, y2]]。x は1文字（「あ」の幅）を10とする単位、y は高さ全体を10とする
export type Square = [[number, number], [number, number]];

export type TextRef =
  | { kind: "title" }
  | { kind: "heading"; which: "row_title" | "col_title" }
  | { kind: "key"; direction: KeyDirection; index: number; field: "key_name" | "text" };

export function textRefKey(ref: TextRef): string {
  switch (ref.kind) {
    case "title":
      return "title";
    case "heading":
      return ref.which;
    case "key":
      return `${ref.direction}-${ref.index}-${ref.field}`;
  }
}

export function getTextContent(data: ProjectData, ref: TextRef): TextContent {
  switch (ref.kind) {
    case "title":
      return data.title_text;
    case "heading":
      return data.key[ref.which];
    case "key":
      return data.key[ref.direction][ref.index]?.[ref.field] ?? [""];
  }
}

export function setTextContent(data: ProjectData, ref: TextRef, content: TextContent) {
  switch (ref.kind) {
    case "title":
      data.title_text = content;
      break;
    case "heading":
      data.key[ref.which] = content;
      break;
    case "key": {
      const key = data.key[ref.direction][ref.index];
      if (key) key[ref.field] = content;
      break;
    }
  }
}

function isSquare(value: unknown): value is Square {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    value.every((range) => Array.isArray(range) && range.length === 2 && range.every((n) => typeof n === "number"))
  );
}

export function getSquares(content: unknown): Square[] {
  if (!Array.isArray(content)) return [];
  return content.slice(1).filter(isSquare);
}

export function addSquare(document: ProjectDocument, ref: TextRef, square: Square): ProjectDocument {
  const content = getTextContent(document.data, ref);
  const exists = getSquares(content).some((current) => JSON.stringify(current) === JSON.stringify(square));
  if (exists) return document;
  const next = structuredClone(document);
  const base = Array.isArray(content) && content.length > 0 ? structuredClone(content) : [getPlainText(content)];
  // 黒塗りは文中画像の指定（オブジェクト）より前に並べる（デスクトップ版の保存順）
  const objectIndex = base.findIndex((value, index) => index > 0 && !Array.isArray(value));
  if (objectIndex === -1) base.push(square);
  else base.splice(objectIndex, 0, square);
  setTextContent(next.data, ref, base);
  return next;
}

export function removeSquare(document: ProjectDocument, ref: TextRef, squareIndex: number): ProjectDocument {
  const content = getTextContent(document.data, ref);
  if (!Array.isArray(content)) return document;
  let count = -1;
  const filtered = content.filter((value, index) => {
    if (index === 0 || !isSquare(value)) return true;
    count++;
    return count !== squareIndex;
  });
  const next = structuredClone(document);
  setTextContent(next.data, ref, filtered);
  return next;
}

// デスクトップ版 snapped_blackout_square と同じ：ドラッグした横位置を文字単位の範囲にする
export function snapSquare(startX: number, endX: number, unitWidth: number, textLength: number): Square {
  if (unitWidth <= 0 || textLength <= 0) return [[0, 0], [0, 10]];
  const maxX = unitWidth * textLength;
  const characterIndex = (x: number) => {
    const clamped = Math.min(Math.max(x, 0), maxX);
    if (clamped === maxX) return textLength - 1;
    return Math.floor(clamped / unitWidth);
  };
  const start = characterIndex(startX);
  const end = characterIndex(endX);
  return [[Math.min(start, end) * 10, (Math.max(start, end) + 1) * 10], [0, 10]];
}

// 文字の一部だけを隠す「細かく黒塗り」：ドラッグした矩形を 1/10 文字・1/10 高さ単位に丸める。
// デスクトップ版の保存形式（[[x1,x2],[y1,y2]]、x は 10 で 1 文字、y は 0～10 で行の高さ全体）のまま扱える。
export function fineSquare(
  startX: number,
  endX: number,
  startY: number,
  endY: number,
  unitWidth: number,
  textLength: number,
  height: number,
): Square | null {
  if (unitWidth <= 0 || textLength <= 0 || height <= 0) return null;
  const toX = (x: number) => Math.min(Math.max(Math.round((x / unitWidth) * 10), 0), textLength * 10);
  const toY = (y: number) => Math.min(Math.max(Math.round((y / height) * 10), 0), 10);
  const x1 = Math.min(toX(startX), toX(endX));
  const x2 = Math.max(toX(startX), toX(endX));
  const y1 = Math.min(toY(startY), toY(endY));
  const y2 = Math.max(toY(startY), toY(endY));
  if (x1 === x2 || y1 === y2) return null;
  return [[x1, x2], [y1, y2]];
}
