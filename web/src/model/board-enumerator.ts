// カギ番号から盤面を列挙する。デスクトップ版 app/lib/crosswordlib/board_enumerator.py の移植。
// 仕様は docs/board-enumerator.md。行は黒マスのビットマスク（bit col が黒）で表す。
import type { NumberingMode } from "./numbering";

export const MIN_ENUMERATOR_SIZE = 4;
export const MAX_ENUMERATOR_SIZE = 9;
export const WHITE = 0;
export const BLACK = 1;

const UNKNOWN_MARKERS = new Set(["", "?", "？", "*", "＊", "■", "●", "黒", "黒塗り"]);

export class BoardEnumerationError extends Error {}

export type ClueNumber = number | null; // null は黒塗りで見えない番号

export type NumberingMatch = {
  mode: NumberingMode;
  vertical: number[];
  horizontal: number[];
};

export type BoardCandidate = {
  size: number;
  grid: number[][]; // grid[row][col] = WHITE | BLACK
  numberings: NumberingMatch[];
};

export type EnumerationStats = {
  exploredStates: number;
  completedBoards: number;
  matchedBoards: number;
  skippedSizes: number[];
};

export type EnumerationOptions = {
  sizes?: number[];
  modes?: NumberingMode[];
  limit?: number | null;
  requirePointSymmetry?: boolean;
  allowUncheckedCells?: boolean;
  onProgress?: (explored: number, found: number, size: number) => void;
  onResult?: (candidate: BoardCandidate) => void;
  isCancelled?: () => boolean;
};

export type EnumerationOutcome = {
  results: BoardCandidate[];
  stats: EnumerationStats;
  cancelled: boolean;
  truncated: boolean;
};

// ---------- 入力の解釈 ----------

export function normalizeCluePattern(values: (string | number | null)[]): ClueNumber[] {
  const normalized: ClueNumber[] = values.map((value) => {
    if (value === null) return null;
    let number: number;
    if (typeof value === "string") {
      const stripped = value.trim();
      if (UNKNOWN_MARKERS.has(stripped)) return null;
      // 全角数字も受け付ける
      const ascii = stripped.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
      if (!/^[+-]?\d+$/.test(ascii)) throw new BoardEnumerationError(`カギ番号として解釈できません: ${value}`);
      number = Number(ascii);
    } else {
      number = value;
    }
    if (!Number.isInteger(number)) throw new BoardEnumerationError(`カギ番号として解釈できません: ${value}`);
    if (number <= 0) throw new BoardEnumerationError("カギ番号は1以上にしてください");
    return number;
  });

  normalized.forEach((number, index) => {
    if (number !== null && number < index + 1) {
      throw new BoardEnumerationError("見えているカギ番号と黒塗り数が矛盾しています");
    }
  });
  const known = normalized
    .map((number, index) => ({ number, index }))
    .filter((entry): entry is { number: number; index: number } => entry.number !== null);
  for (let i = 0; i + 1 < known.length; i++) {
    if (known[i + 1].number - known[i].number < known[i + 1].index - known[i].index) {
      throw new BoardEnumerationError("カギ番号は黒塗り部分を含めて単調増加する必要があります");
    }
  }
  return normalized;
}

export function parseCluePatternText(text: string): ClueNumber[] {
  const tokens = text.trim().split(/[\s,、，]+/).filter(Boolean);
  if (tokens.length === 0) throw new BoardEnumerationError("カギ番号を1つ以上入力してください");
  return normalizeCluePattern(tokens);
}

// ---------- ビットマスクの補助 ----------

function bitCount(mask: number): number {
  let count = 0;
  while (mask) {
    count += mask & 1;
    mask >>= 1;
  }
  return count;
}

export function whiteRunLengths(mask: number, size: number): number[] {
  const runs: number[] = [];
  let length = 0;
  for (let index = 0; index < size; index++) {
    if (mask & (1 << index)) {
      if (length) {
        runs.push(length);
        length = 0;
      }
    } else {
      length++;
    }
  }
  if (length) runs.push(length);
  return runs;
}

export function reverseMask(mask: number, size: number): number {
  let result = 0;
  for (let index = 0; index < size; index++) {
    if (mask & (1 << index)) result |= 1 << (size - 1 - index);
  }
  return result;
}

function isBlack(rows: number[], row: number, col: number): boolean {
  return Boolean(rows[row] & (1 << col));
}

function columnMask(rows: number[], col: number, size: number): number {
  let mask = 0;
  for (let row = 0; row < size; row++) if (isBlack(rows, row, col)) mask |= 1 << row;
  return mask;
}

function rowClueCount(mask: number, size: number): number {
  return whiteRunLengths(mask, size).length;
}

// カギになる（長さ2以上の）白連続の数
function clueRunCount(mask: number, size: number): number {
  return whiteRunLengths(mask, size).filter((length) => length >= 2).length;
}

const validRowMasksCache = new Map<number, number[]>();
export function validRowMasks(size: number): number[] {
  const cached = validRowMasksCache.get(size);
  if (cached) return cached;
  const masks: number[] = [];
  for (let mask = 0; mask < 1 << size; mask++) {
    if (mask & (mask << 1)) continue;
    if (whiteRunLengths(mask, size).some((length) => length === 1)) continue;
    masks.push(mask);
  }
  validRowMasksCache.set(size, masks);
  return masks;
}

// 1文字（クロスしない）白マスを許す場合：黒マスの左右隣接だけを禁止する
const uncheckedMasksCache = new Map<number, number[]>();
function validRowMasksUnchecked(size: number): number[] {
  const cached = uncheckedMasksCache.get(size);
  if (cached) return cached;
  const masks: number[] = [];
  for (let mask = 0; mask < 1 << size; mask++) if (!(mask & (mask << 1))) masks.push(mask);
  uncheckedMasksCache.set(size, masks);
  return masks;
}

function runLengthInMask(mask: number, index: number, size: number): number {
  if (mask & (1 << index)) return 0;
  let length = 1;
  for (let step = index - 1; step >= 0 && !(mask & (1 << step)); step--) length++;
  for (let step = index + 1; step < size && !(mask & (1 << step)); step++) length++;
  return length;
}

// ---------- 盤面の規則 ----------

export function blackCellsNotAdjacent(rows: number[]): boolean {
  for (let index = 0; index < rows.length; index++) {
    if (rows[index] & (rows[index] << 1)) return false;
    if (index && rows[index] & rows[index - 1]) return false;
  }
  return true;
}

export function noSingleCharacterClues(rows: number[], size: number): boolean {
  for (const mask of rows) if (whiteRunLengths(mask, size).some((length) => length === 1)) return false;
  for (let col = 0; col < size; col++) {
    if (whiteRunLengths(columnMask(rows, col, size), size).some((length) => length === 1)) return false;
  }
  return true;
}

export function noIsolatedWhiteCells(rows: number[], size: number): boolean {
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (isBlack(rows, row, col)) continue;
      if (runLengthInMask(rows[row], col, size) >= 2) continue;
      if (runLengthInMask(columnMask(rows, col, size), row, size) < 2) return false;
    }
  }
  return true;
}

export function whiteCellsConnected(rows: number[], size: number): boolean {
  let start: [number, number] | null = null;
  for (let row = 0; row < size && !start; row++) {
    for (let col = 0; col < size; col++) {
      if (!isBlack(rows, row, col)) {
        start = [row, col];
        break;
      }
    }
  }
  if (!start) return false;
  const visited = new Set<number>([start[0] * size + start[1]]);
  const queue: [number, number][] = [start];
  while (queue.length) {
    const [row, col] = queue.shift()!;
    for (const [r, c] of [
      [row - 1, col],
      [row + 1, col],
      [row, col - 1],
      [row, col + 1],
    ]) {
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      const key = r * size + c;
      if (visited.has(key) || isBlack(rows, r, c)) continue;
      visited.add(key);
      queue.push([r, c]);
    }
  }
  const whiteCount = size * size - rows.reduce((sum, mask) => sum + bitCount(mask), 0);
  return visited.size === whiteCount;
}

export function pointSymmetric(rows: number[], size: number): boolean {
  return rows.every((mask, row) => rows[size - 1 - row] === reverseMask(mask, size));
}

export function boardRulesValid(rows: number[], size: number): boolean {
  return (
    blackCellsNotAdjacent(rows) &&
    noSingleCharacterClues(rows, size) &&
    whiteCellsConnected(rows, size) &&
    pointSymmetric(rows, size)
  );
}

function verticalClueCount(rows: number[], size: number): number {
  let total = 0;
  for (let col = 0; col < size; col++) total += whiteRunLengths(columnMask(rows, col, size), size).length;
  return total;
}

// ---------- カギ番号 ----------

function clueStartCells(rows: number[], size: number) {
  const vertical = new Set<number>();
  const horizontal = new Set<number>();
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (isBlack(rows, row, col)) continue;
      if ((row === 0 || isBlack(rows, row - 1, col)) && row + 1 < size && !isBlack(rows, row + 1, col)) {
        vertical.add(row * size + col);
      }
      if ((col === 0 || isBlack(rows, row, col - 1)) && col + 1 < size && !isBlack(rows, row, col + 1)) {
        horizontal.add(row * size + col);
      }
    }
  }
  return { vertical, horizontal };
}

export function clueNumbers(rows: number[], size: number, mode: NumberingMode) {
  const { vertical, horizontal } = clueStartCells(rows, size);
  const numbers = new Map<number, number>();
  let next = 1;
  for (let a = 0; a < size; a++) {
    for (let b = 0; b < size; b++) {
      const [row, col] = mode === "top_priority" ? [a, b] : [b, a];
      const key = row * size + col;
      if (vertical.has(key) || horizontal.has(key)) numbers.set(key, next++);
    }
  }
  const sorted = (cells: Set<number>) => [...cells].map((key) => numbers.get(key)!).sort((x, y) => x - y);
  return { vertical: sorted(vertical), horizontal: sorted(horizontal) };
}

export function patternMatches(pattern: ClueNumber[], actual: number[]): boolean {
  return pattern.length === actual.length && pattern.every((expected, index) => expected === null || expected === actual[index]);
}

function matchingNumberings(
  rows: number[],
  size: number,
  verticalPattern: ClueNumber[],
  horizontalPattern: ClueNumber[],
  modes: NumberingMode[],
): NumberingMatch[] {
  const matches: NumberingMatch[] = [];
  for (const mode of modes) {
    const { vertical, horizontal } = clueNumbers(rows, size, mode);
    if (patternMatches(verticalPattern, vertical) && patternMatches(horizontalPattern, horizontal)) {
      matches.push({ mode, vertical, horizontal });
    }
  }
  return matches;
}

// ---------- サイズの事前判定 ----------

const possibleHorizontalCache = new Map<number, Set<number>>();
function possibleHorizontalCounts(size: number): Set<number> {
  const cached = possibleHorizontalCache.get(size);
  if (cached) return cached;
  const counts = [...new Set(validRowMasks(size).map((mask) => rowClueCount(mask, size)))];
  let partial = new Set<number>([0]);
  for (let i = 0; i < Math.floor(size / 2); i++) {
    const next = new Set<number>();
    for (const current of partial) for (const count of counts) next.add(current + count);
    partial = next;
  }
  const totals = new Set<number>();
  if (size % 2 === 0) {
    for (const value of partial) totals.add(value * 2);
  } else {
    const centerCounts = new Set(
      validRowMasks(size)
        .filter((mask) => mask === reverseMask(mask, size))
        .map((mask) => rowClueCount(mask, size)),
    );
    for (const value of partial) for (const center of centerCounts) totals.add(value * 2 + center);
  }
  possibleHorizontalCache.set(size, totals);
  return totals;
}

export function sizeCanMatch(size: number, verticalCount: number, horizontalCount: number, maxKnownNumber = 0): boolean {
  if (maxKnownNumber > verticalCount + horizontalCount) return false;
  if (size % 2 === 0) {
    if (verticalCount % 2 || horizontalCount % 2) return false;
  } else if (verticalCount % 2 !== horizontalCount % 2) {
    return false;
  }
  return possibleHorizontalCounts(size).has(horizontalCount);
}

function generalSizeFeasible(
  size: number,
  verticalCount: number,
  horizontalCount: number,
  maxKnownNumber: number,
  minRowCount: number,
  maxRowCount: number,
): boolean {
  if (maxKnownNumber > verticalCount + horizontalCount) return false;
  return (
    size * minRowCount <= horizontalCount &&
    horizontalCount <= size * maxRowCount &&
    size * minRowCount <= verticalCount &&
    verticalCount <= size * maxRowCount
  );
}

function rowsGroupedByClueCount(size: number): Map<number, number[]> {
  const groups = new Map<number, number[]>();
  for (const mask of validRowMasks(size)) {
    const count = rowClueCount(mask, size);
    if (!groups.has(count)) groups.set(count, []);
    groups.get(count)!.push(mask);
  }
  return groups;
}

function centerRows(size: number, verticalCount: number): number[] {
  if (size % 2 === 0) return [];
  const center = Math.floor(size / 2);
  const centerBlack = verticalCount % 2 === 0;
  return validRowMasks(size).filter(
    (mask) => mask === reverseMask(mask, size) && Boolean(mask & (1 << center)) === centerBlack,
  );
}

function closesSingleVerticalCell(previousPrevious: number | null, previous: number | null, current: number, size: number) {
  if (previous === null) return false;
  for (let col = 0; col < size; col++) {
    const bit = 1 << col;
    if (!(current & bit)) continue;
    const previousIsWhite = !(previous & bit);
    const startsAtEdge = previousPrevious === null;
    const startsAfterBlack = previousPrevious !== null && Boolean(previousPrevious & bit);
    if (previousIsWhite && (startsAtEdge || startsAfterBlack)) return true;
  }
  return false;
}

function closesBadVerticalCell(
  previousPrevious: number | null,
  previous: number | null,
  current: number,
  size: number,
  allowUnchecked: boolean,
) {
  if (previous === null) return false;
  for (let col = 0; col < size; col++) {
    const bit = 1 << col;
    if (!(current & bit) || previous & bit) continue;
    const startsAtEdge = previousPrevious === null;
    const startsAfterBlack = previousPrevious !== null && Boolean(previousPrevious & bit);
    if (!(startsAtEdge || startsAfterBlack)) continue;
    if (!allowUnchecked) return true;
    if (runLengthInMask(previous, col, size) < 2) return true;
  }
  return false;
}

function toGrid(rows: number[], size: number): number[][] {
  return rows.map((mask) => Array.from({ length: size }, (_, col) => (mask & (1 << col) ? BLACK : WHITE)));
}

function buildSymmetricRows(topRows: number[], center: number | null, size: number): number[] {
  const bottom = [...topRows].reverse().map((mask) => reverseMask(mask, size));
  return size % 2 ? [...topRows, center!, ...bottom] : [...topRows, ...bottom];
}

// ---------- 列挙 ----------

export function enumerateBoards(
  verticalClues: (string | number | null)[],
  horizontalClues: (string | number | null)[],
  options: EnumerationOptions = {},
): EnumerationOutcome {
  const verticalPattern = normalizeCluePattern(verticalClues);
  const horizontalPattern = normalizeCluePattern(horizontalClues);
  const modes = [...new Set(options.modes ?? (["top_priority", "left_priority"] as NumberingMode[]))];
  if (modes.length === 0) throw new BoardEnumerationError("採番方式を1つ以上指定してください");
  const sizes = [...new Set(options.sizes ?? [4, 5, 6, 7, 8, 9])];
  for (const size of sizes) {
    if (!Number.isInteger(size) || size < MIN_ENUMERATOR_SIZE || size > MAX_ENUMERATOR_SIZE) {
      throw new BoardEnumerationError("盤面サイズは4～9の整数にしてください");
    }
  }
  const limit = options.limit ?? null;
  if (limit !== null && limit <= 0) throw new BoardEnumerationError("結果件数の上限は1以上にしてください");
  const requirePointSymmetry = options.requirePointSymmetry ?? true;
  const allowUnchecked = options.allowUncheckedCells ?? false;
  const { onProgress, onResult, isCancelled } = options;

  const verticalCount = verticalPattern.length;
  const horizontalCount = horizontalPattern.length;
  const maxKnownNumber = Math.max(0, ...[...verticalPattern, ...horizontalPattern].filter((n): n is number => n !== null));

  const results: BoardCandidate[] = [];
  const skippedSizes: number[] = [];
  let exploredStates = 0;
  let completedBoards = 0;
  let cancelled = false;
  let truncated = false;

  const addResult = (rows: number[], size: number, matches: NumberingMatch[]) => {
    const candidate = { size, grid: toGrid(rows, size), numberings: matches };
    results.push(candidate);
    onResult?.(candidate);
    if (limit !== null && results.length >= limit) truncated = true;
  };

  const tick = (size: number) => {
    exploredStates++;
    if (onProgress && exploredStates % 1000 === 0) onProgress(exploredStates, results.length, size);
    if (isCancelled?.()) cancelled = true;
  };

  for (const size of sizes) {
    if (isCancelled?.()) {
      cancelled = true;
      break;
    }

    if (!requirePointSymmetry || allowUnchecked) {
      // 行単位の逐次探索（上優先番号の前方一致で枝刈り）
      const masksAll = allowUnchecked ? validRowMasksUnchecked(size) : validRowMasks(size);
      const countsByMask = new Map(masksAll.map((mask) => [mask, clueRunCount(mask, size)]));
      const countValues = [...countsByMask.values()];
      const minCount = Math.min(...countValues);
      const maxCount = Math.max(...countValues);
      if (!generalSizeFeasible(size, verticalCount, horizontalCount, maxKnownNumber, minCount, maxCount)) {
        skippedSizes.push(size);
        continue;
      }
      const topOnly = modes.length === 1 && modes[0] === "top_priority";
      const rowsStack: number[] = [];
      // [割り当て済み番号, 確定タテカギ数, 確定ヨコカギ数]
      const prefixStates: [number, number, number][] = [[0, 0, 0]];
      let stopSize = false;

      // row 行の開始マスを確定して矛盾を調べる（次の行を積んだ後に呼ぶ）
      const processDeterminedRow = (rowIndex: number): [number, number, number] | null => {
        let [number, vIndex, hIndex] = prefixStates[prefixStates.length - 1];
        const mask = rowsStack[rowIndex];
        const above = rowIndex ? rowsStack[rowIndex - 1] : null;
        const below = rowIndex + 1 < rowsStack.length ? rowsStack[rowIndex + 1] : null;
        for (let col = 0; col < size; col++) {
          const bit = 1 << col;
          if (mask & bit) continue;
          const isVertical =
            (rowIndex === 0 || Boolean(above! & bit)) && rowIndex + 1 < size && below !== null && !(below & bit);
          const isHorizontal = (col === 0 || Boolean(mask & (bit >> 1))) && col + 1 < size && !(mask & (bit << 1));
          if (!isVertical && !isHorizontal) continue;
          number++;
          if (isVertical) {
            if (vIndex >= verticalCount) return null;
            const expected = verticalPattern[vIndex];
            if (topOnly && expected !== null && expected !== number) return null;
            vIndex++;
          }
          if (isHorizontal) {
            if (hIndex >= horizontalCount) return null;
            const expected = horizontalPattern[hIndex];
            if (topOnly && expected !== null && expected !== number) return null;
            hIndex++;
          }
        }
        return [number, vIndex, hIndex];
      };

      const searchGeneral = (depth: number, clueSum: number): void => {
        if (stopSize) return;
        tick(size);
        if (cancelled) {
          stopSize = true;
          return;
        }
        if (depth === size) {
          const state = processDeterminedRow(size - 1);
          if (!state) return;
          if (state[1] !== verticalCount || state[2] !== horizontalCount) return;
          const rows = [...rowsStack];
          if (allowUnchecked) {
            if (!noIsolatedWhiteCells(rows, size)) return;
          } else if (!noSingleCharacterClues(rows, size)) {
            return;
          }
          if (!whiteCellsConnected(rows, size)) return;
          completedBoards++;
          const matches = matchingNumberings(rows, size, verticalPattern, horizontalPattern, modes);
          if (matches.length === 0) return;
          addResult(rows, size, matches);
          if (truncated) stopSize = true;
          return;
        }

        const previous = rowsStack.length ? rowsStack[rowsStack.length - 1] : null;
        const previousPrevious = rowsStack.length >= 2 ? rowsStack[rowsStack.length - 2] : null;
        const remaining = size - depth - 1;
        const mirror = size - 1 - depth;
        let candidates: number[];
        if (requirePointSymmetry && mirror < depth) {
          // 下半分は上半分の 180 度回転で確定
          const forced = reverseMask(rowsStack[mirror], size);
          candidates = countsByMask.has(forced) ? [forced] : [];
        } else if (requirePointSymmetry && mirror === depth) {
          candidates = masksAll.filter((mask) => mask === reverseMask(mask, size));
        } else {
          candidates = masksAll;
        }
        for (const mask of candidates) {
          const newSum = clueSum + countsByMask.get(mask)!;
          if (newSum + remaining * minCount > horizontalCount) continue;
          if (newSum + remaining * maxCount < horizontalCount) continue;
          if (previous !== null && previous & mask) continue;
          if (closesBadVerticalCell(previousPrevious, previous, mask, size, allowUnchecked)) continue;
          rowsStack.push(mask);
          const state = depth === 0 ? prefixStates[prefixStates.length - 1] : processDeterminedRow(depth - 1);
          if (state) {
            prefixStates.push(state);
            searchGeneral(depth + 1, newSum);
            prefixStates.pop();
          }
          rowsStack.pop();
          if (stopSize) return;
        }
      };

      searchGeneral(0, 0);
      if (cancelled || truncated) break;
      continue;
    }

    // 点対称・1文字マス禁止：上半分の行だけを選ぶ探索
    if (!sizeCanMatch(size, verticalCount, horizontalCount, maxKnownNumber)) {
      skippedSizes.push(size);
      continue;
    }
    const groups = rowsGroupedByClueCount(size);
    const groupCounts = [...groups.keys()];
    const minGroup = Math.min(...groupCounts);
    const maxGroup = Math.max(...groupCounts);
    const centerOptions: (number | null)[] = size % 2 === 0 ? [null] : centerRows(size, verticalCount);
    if (centerOptions.length === 0) {
      skippedSizes.push(size);
      continue;
    }
    const halfHeight = Math.floor(size / 2);
    let stopSize = false;
    for (const center of centerOptions) {
      const centerHorizontal = center === null ? 0 : rowClueCount(center, size);
      const remainingHorizontal = horizontalCount - centerHorizontal;
      if (remainingHorizontal < 0 || remainingHorizontal % 2) continue;
      const topTarget = remainingHorizontal / 2;
      const topRows: number[] = [];

      const searchRows = (depth: number, clueSum: number): void => {
        if (stopSize) return;
        tick(size);
        if (cancelled) {
          stopSize = true;
          return;
        }
        const remainingRows = halfHeight - depth;
        if (remainingRows === 0) {
          if (clueSum !== topTarget) return;
        } else if (!(clueSum + minGroup * remainingRows <= topTarget && topTarget <= clueSum + maxGroup * remainingRows)) {
          return;
        }
        if (depth === halfHeight) {
          const rows = buildSymmetricRows(topRows, center, size);
          if (!boardRulesValid(rows, size)) return;
          completedBoards++;
          if (verticalClueCount(rows, size) !== verticalCount) return;
          const matches = matchingNumberings(rows, size, verticalPattern, horizontalPattern, modes);
          if (matches.length === 0) return;
          addResult(rows, size, matches);
          if (truncated) stopSize = true;
          return;
        }
        const previous = topRows.length ? topRows[topRows.length - 1] : null;
        const previousPrevious = topRows.length >= 2 ? topRows[topRows.length - 2] : null;
        for (const [clueCount, masks] of groups) {
          if (clueSum + clueCount > topTarget) continue;
          for (const mask of masks) {
            if (previous !== null && previous & mask) continue;
            if (closesSingleVerticalCell(previousPrevious, previous, mask, size)) continue;
            topRows.push(mask);
            searchRows(depth + 1, clueSum + clueCount);
            topRows.pop();
            if (stopSize) return;
          }
        }
      };

      searchRows(0, 0);
      if (stopSize) break;
    }
    if (cancelled || truncated) break;
  }

  return {
    results,
    stats: { exploredStates, completedBoards, matchedBoards: results.length, skippedSizes },
    cancelled,
    truncated,
  };
}
