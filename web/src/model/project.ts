// デスクトップ版（app/）と同じ data.json 形式を扱うモデル。
// 未対応のフィールド（黒塗り・文中画像・書式など）は触らずにそのまま保持し、
// Web版で保存してもデスクトップ版の情報が失われないようにする。
import defaultDocument from "./default-project.json";
import { computeNumbering, type NumberingMode } from "./numbering";

export const CELL_WHITE = 0;
export const CELL_BLACK = 1;
export const CELL_DOUBLE = 2;

export const MIN_BOARD_SIZE = 4;
export const MAX_BOARD_SIZE = 9;
export const KEY_NUMBER = 80;
export const CURRENT_FORMAT_VERSION = 2;
const SUPPORTED_VERSIONS = [0, 1, 2];

export type CellData = {
  state: number;
  charactor: string;
  [extra: string]: unknown;
};

// テキスト欄の保存形式: [本文, 黒塗り矩形..., {inline_images: [...]}]
export type TextContent = unknown[];

export type KeyEntry = {
  key_name: TextContent;
  text: TextContent;
  answer: string;
  [extra: string]: unknown;
};

export type ProjectData = {
  cell: {
    board_size: number;
    grid_data: CellData[][];
    board_trans: number;
    numbering_mode?: string;
    final_marks?: unknown; // 最終回答の記号の位置（[行, 列] の並び。Web版で追加）
    [extra: string]: unknown;
  };
  key: {
    row_title: TextContent;
    col_title: TextContent;
    row_key: KeyEntry[];
    col_key: KeyEntry[];
    key_trans: number;
    key_sort: number;
    [extra: string]: unknown;
  };
  world: Record<string, unknown> & { title_text: string };
  title_text: TextContent;
  image_assets?: Record<string, unknown>;
  [extra: string]: unknown;
};

export type ProjectDocument = {
  format_version: number;
  data: ProjectData;
};

export class ProjectFormatError extends Error {}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function emptyKeyEntry(): KeyEntry {
  return { key_name: [""], text: [""], answer: "" };
}

function emptyCell(): CellData {
  return { state: CELL_WHITE, charactor: "" };
}

// ---------- テキスト欄 ----------

export function getPlainText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content) && content.length > 0) return String(content[0]);
  return "";
}

export function setPlainText(content: unknown, text: string): TextContent {
  // 黒塗り矩形や文中画像（先頭以外の要素）はそのまま残す
  if (Array.isArray(content) && content.length > 0) {
    return [text, ...content.slice(1)];
  }
  return [text];
}

export function countBlackouts(content: unknown): number {
  if (!Array.isArray(content)) return 0;
  return content.slice(1).filter((value) => Array.isArray(value)).length;
}

export function countInlineImages(content: unknown): number {
  if (!Array.isArray(content)) return 0;
  for (const value of content.slice(1)) {
    if (isRecord(value) && Array.isArray(value.inline_images)) {
      return value.inline_images.length;
    }
  }
  return 0;
}

// ---------- 読み込み・新規作成 ----------

export function makeNewProject(size = 5): ProjectDocument {
  const document = clone(defaultDocument) as unknown as ProjectDocument;
  resizeBoardInPlace(document.data, size);
  return refreshNumbering(document);
}

export function parseProjectJson(text: string): ProjectDocument {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ProjectFormatError("JSONとして読み込めませんでした。");
  }
  return normalizeProject(value);
}

export function normalizeProject(value: unknown): ProjectDocument {
  if (!isRecord(value) || !isRecord(value.data)) {
    throw new ProjectFormatError("CrossMakerのプロジェクトファイルではありません。");
  }
  const version =
    typeof value.format_version === "number" ? value.format_version : 0;
  if (!SUPPORTED_VERSIONS.includes(version)) {
    throw new ProjectFormatError(`未対応のプロジェクト形式です: version ${version}`);
  }

  const template = clone(defaultDocument) as unknown as ProjectDocument;
  const data = clone(value.data) as Record<string, unknown>;

  // 足りないセクション・項目はデスクトップ版の既定値で補う
  const cell = isRecord(data.cell) ? data.cell : {};
  const size = Number(cell.board_size);
  if (!Number.isInteger(size) || size < MIN_BOARD_SIZE || size > MAX_BOARD_SIZE) {
    throw new ProjectFormatError("盤のサイズが不正です（4～9に対応）。");
  }
  if (!Array.isArray(cell.grid_data)) {
    throw new ProjectFormatError("盤面データがありません。");
  }
  const grid: CellData[][] = [];
  for (let r = 0; r < size; r++) {
    const sourceRow = Array.isArray(cell.grid_data[r]) ? cell.grid_data[r] : [];
    const row: CellData[] = [];
    for (let c = 0; c < size; c++) {
      const source = sourceRow[c];
      row.push(
        isRecord(source)
          ? {
              ...source,
              state: Number(source.state) || CELL_WHITE,
              charactor: typeof source.charactor === "string" ? source.charactor : "",
            }
          : emptyCell(),
      );
    }
    grid.push(row);
  }
  data.cell = {
    ...template.data.cell,
    ...cell,
    board_size: size,
    grid_data: grid,
    board_trans: Number(cell.board_trans) ? 1 : 0,
  };

  const key = isRecord(data.key) ? data.key : {};
  const padKeys = (list: unknown): KeyEntry[] => {
    const source = Array.isArray(list) ? list : [];
    return Array.from({ length: KEY_NUMBER }, (_, index) => {
      const entry = source[index];
      return isRecord(entry)
        ? ({ ...emptyKeyEntry(), ...entry } as KeyEntry)
        : emptyKeyEntry();
    });
  };
  data.key = {
    ...template.data.key,
    ...key,
    row_key: padKeys(key.row_key),
    col_key: padKeys(key.col_key),
    key_trans: Number(key.key_trans) ? 1 : 0,
    key_sort: Number(key.key_sort) ? 1 : 0,
  };

  const world = isRecord(data.world) ? data.world : {};
  data.world = { ...template.data.world, ...world };
  if (data.title_text === undefined) {
    data.title_text = [String((data.world as Record<string, unknown>).title_text ?? "")];
  }
  // デスクトップ版は読み込み時に world.title_text を指示文として表示する
  data.title_text = setPlainText(
    data.title_text,
    String((data.world as Record<string, unknown>).title_text ?? getPlainText(data.title_text)),
  );
  if (!isRecord(data.image_assets)) data.image_assets = {};

  return refreshNumbering({
    format_version: CURRENT_FORMAT_VERSION,
    data: data as unknown as ProjectData,
  });
}

export function serializeProject(document: ProjectDocument): string {
  return JSON.stringify(
    { format_version: CURRENT_FORMAT_VERSION, data: document.data },
    null,
    2,
  );
}

// ---------- 盤面 ----------

export function getNumberingMode(data: ProjectData): NumberingMode {
  return data.cell.numbering_mode === "left_priority" ? "left_priority" : "top_priority";
}

// 盤の転置表示（board_trans）を考慮して、画面上の位置をデータ上の位置へ変換する
export function toDataPosition(data: ProjectData, row: number, col: number): [number, number] {
  return data.cell.board_trans ? [col, row] : [row, col];
}

export function getDisplayCell(data: ProjectData, row: number, col: number): CellData {
  const [r, c] = toDataPosition(data, row, col);
  return data.cell.grid_data[r][c];
}

function resizeBoardInPlace(data: ProjectData, size: number) {
  const old = data.cell.grid_data;
  data.cell.grid_data = Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (_, c) => old[r]?.[c] ?? emptyCell()),
  );
  data.cell.board_size = size;
}

export function resizeBoard(document: ProjectDocument, size: number): ProjectDocument {
  if (size < MIN_BOARD_SIZE || size > MAX_BOARD_SIZE) return document;
  const next = clone(document);
  resizeBoardInPlace(next.data, size);
  return refreshNumbering(next);
}

export type CellUpdate = { state?: number; charactor?: string };

// 画面上の位置で複数マスをまとめて更新する
export function updateCells(
  document: ProjectDocument,
  updates: { row: number; col: number; update: CellUpdate }[],
): ProjectDocument {
  if (updates.length === 0) return document;
  const next = clone(document);
  for (const { row, col, update } of updates) {
    const [r, c] = toDataPosition(next.data, row, col);
    const cell = next.data.cell.grid_data[r]?.[c];
    if (!cell) continue;
    if (update.state !== undefined) cell.state = update.state;
    if (update.charactor !== undefined) cell.charactor = update.charactor;
    // 黒マスに文字は残さない（デスクトップ版の盤面列挙反映と同じ扱い）
    if (cell.state === CELL_BLACK) cell.charactor = "";
  }
  return refreshNumbering(next);
}

export function setNumberingMode(document: ProjectDocument, mode: NumberingMode): ProjectDocument {
  const next = clone(document);
  next.data.cell.numbering_mode = mode;
  return refreshNumbering(next);
}

// カギ番号と答えを盤面から計算し直し、カギ欄に書き込む。
// カギ文は「何番目のカギか」で紐づく（デスクトップ版と同じ）。
export function refreshNumbering(document: ProjectDocument): ProjectDocument {
  const { data } = document;
  // 黒マスになった・盤の外に出たマスの最終回答記号は外す
  if (data.cell.final_marks !== undefined) data.cell.final_marks = getFinalMarks(data);
  const states = data.cell.grid_data.map((row) => row.map((cell) => cell.state === CELL_BLACK));
  const chars = data.cell.grid_data.map((row) => row.map((cell) => cell.charactor));
  const result = computeNumbering(states, chars, getNumberingMode(data));
  const apply = (keys: KeyEntry[], entries: { number: number; answer: string }[]) => {
    keys.forEach((key, index) => {
      const entry = entries[index];
      key.key_name = setPlainText(key.key_name, entry ? String(entry.number) : "");
      key.answer = entry ? entry.answer : "";
    });
  };
  apply(data.key.row_key, result.vertical);
  apply(data.key.col_key, result.horizontal);
  return document;
}

export function getBoardNumbers(data: ProjectData): (number | null)[][] {
  const states = data.cell.grid_data.map((row) => row.map((cell) => cell.state === CELL_BLACK));
  const chars = data.cell.grid_data.map((row) => row.map((cell) => cell.charactor));
  return computeNumbering(states, chars, getNumberingMode(data)).numbers;
}

export function clearBoardAndKeys(document: ProjectDocument): ProjectDocument {
  const next = clone(document);
  for (const row of next.data.cell.grid_data) {
    for (const cell of row) {
      cell.state = CELL_WHITE;
      cell.charactor = "";
    }
  }
  // 本文・黒塗り・文中画像を消す。カギ番号と見出しは文字を残して黒塗りだけ消す
  for (const key of [...next.data.key.row_key, ...next.data.key.col_key]) {
    key.text = [""];
    key.key_name = [getPlainText(key.key_name)];
  }
  next.data.key.row_title = [getPlainText(next.data.key.row_title)];
  next.data.key.col_title = [getPlainText(next.data.key.col_title)];
  next.data.title_text = [""];
  next.data.world.title_text = "";
  if (next.data.cell.final_marks !== undefined) next.data.cell.final_marks = [];
  return refreshNumbering(next);
}

// ---------- 文章 ----------

export type KeyDirection = "row_key" | "col_key";

export function setKeyText(
  document: ProjectDocument,
  direction: KeyDirection,
  index: number,
  text: string,
): ProjectDocument {
  const next = clone(document);
  const key = next.data.key[direction][index];
  if (!key) return document;
  key.text = setPlainText(key.text, text);
  return next;
}

export function setTitleText(document: ProjectDocument, text: string): ProjectDocument {
  const next = clone(document);
  next.data.title_text = setPlainText(next.data.title_text, text);
  next.data.world.title_text = text;
  return next;
}

export function setKeyHeading(
  document: ProjectDocument,
  which: "row_title" | "col_title",
  text: string,
): ProjectDocument {
  const next = clone(document);
  next.data.key[which] = setPlainText(next.data.key[which], text);
  return next;
}

// ---------- 盤面列挙との連携 ----------

// 今のカギ欄から列挙の入力を作る（デスクトップ版 get_clue_number_patterns と同じ）。
// 番号が黒塗りされたカギは不明（null）として扱う。
export function getCluePatterns(data: ProjectData): { vertical: (number | string | null)[]; horizontal: (number | string | null)[] } {
  const pattern = (keys: KeyEntry[]) =>
    keys
      .filter((key) => getPlainText(key.key_name) !== "")
      .map((key) => {
        if (countBlackouts(key.key_name) > 0) return null;
        const text = getPlainText(key.key_name).trim();
        return /^\d+$/.test(text) ? Number(text) : text;
      });
  return { vertical: pattern(data.key.row_key), horizontal: pattern(data.key.col_key) };
}

// 列挙した黒マス配置を盤面に反映する（デスクトップ版 apply_black_grid と同じ）。
// grid[row][col] が 1 なら黒マス。白マスの文字と二重マスは残す。
export function applyBlackGrid(document: ProjectDocument, grid: number[][], mode: NumberingMode): ProjectDocument {
  const size = grid.length;
  if (size < MIN_BOARD_SIZE || size > MAX_BOARD_SIZE || grid.some((row) => row.length !== size)) return document;
  const next = clone(document);
  next.data.cell.numbering_mode = mode;
  resizeBoardInPlace(next.data, size);
  grid.forEach((row, r) =>
    row.forEach((value, c) => {
      const cell = next.data.cell.grid_data[r][c];
      if (value === 1) {
        cell.state = CELL_BLACK;
        cell.charactor = "";
      } else if (cell.state === CELL_BLACK) {
        cell.state = CELL_WHITE;
      }
    }),
  );
  return refreshNumbering(next);
}

// ---------- 最終回答の記号 ----------
// 最終回答に使うマスに、選んだ順で A, B, C… の記号を付ける（マスの右上に表示）。
// data.cell.final_marks に [行, 列]（データ上の位置）を記号の順に保存する。

export type MarkPosition = [number, number];

// 0 → A、25 → Z、26 → AA …
export function markLabel(index: number): string {
  let label = "";
  let n = index;
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}

// 有効な記号の位置（盤内・白マス・重複なし）を記号の順に返す
export function getFinalMarks(data: ProjectData): MarkPosition[] {
  const source = data.cell.final_marks;
  if (!Array.isArray(source)) return [];
  const size = data.cell.board_size;
  const seen = new Set<string>();
  const marks: MarkPosition[] = [];
  for (const value of source) {
    if (!Array.isArray(value) || value.length !== 2) continue;
    const [row, col] = value.map(Number);
    if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || col < 0 || row >= size || col >= size) continue;
    if (data.cell.grid_data[row][col].state === CELL_BLACK) continue;
    const key = `${row},${col}`;
    if (seen.has(key)) continue;
    seen.add(key);
    marks.push([row, col]);
  }
  return marks;
}

// データ上の位置ごとの記号（無ければ null）
export function getFinalMarkLabels(data: ProjectData): (string | null)[][] {
  const size = data.cell.board_size;
  const labels: (string | null)[][] = Array.from({ length: size }, () => Array(size).fill(null));
  getFinalMarks(data).forEach(([row, col], index) => {
    labels[row][col] = markLabel(index);
  });
  return labels;
}

// 画面上の位置のマスに次の記号を付ける。付いていれば外して、後ろの記号を詰める
export function toggleFinalMark(document: ProjectDocument, row: number, col: number): ProjectDocument {
  const [r, c] = toDataPosition(document.data, row, col);
  const state = document.data.cell.grid_data[r]?.[c]?.state;
  if (state === undefined || state === CELL_BLACK) return document;
  const marks = getFinalMarks(document.data);
  const index = marks.findIndex(([mr, mc]) => mr === r && mc === c);
  const next = clone(document);
  next.data.cell.final_marks = index >= 0 ? marks.filter((_, i) => i !== index) : [...marks, [r, c]];
  return next;
}

export function clearFinalMarks(document: ProjectDocument): ProjectDocument {
  const next = clone(document);
  next.data.cell.final_marks = [];
  return next;
}

// 最終回答：記号の順に、そのマスの文字を並べる
export function getFinalAnswer(data: ProjectData): { label: string; char: string }[] {
  return getFinalMarks(data).map(([row, col], index) => ({
    label: markLabel(index),
    char: data.cell.grid_data[row][col].charactor,
  }));
}
