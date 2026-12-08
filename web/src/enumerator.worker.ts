// 盤面列挙を画面と別スレッドで実行する。中断は worker.terminate() で行う。
import { BoardEnumerationError, enumerateBoards, type BoardCandidate } from "./model/board-enumerator";
import type { NumberingMode } from "./model/numbering";

export type EnumeratorRequest = {
  vertical: (string | number | null)[];
  horizontal: (string | number | null)[];
  sizes: number[];
  modes: NumberingMode[];
  limit: number | null;
  requirePointSymmetry: boolean;
  allowUncheckedCells: boolean;
};

export type EnumeratorMessage =
  | { type: "progress"; explored: number; found: number; size: number }
  | { type: "result"; candidate: BoardCandidate }
  | { type: "done"; explored: number; truncated: boolean; skippedSizes: number[] }
  | { type: "error"; message: string };

const post = (message: EnumeratorMessage) => self.postMessage(message);

self.onmessage = (event: MessageEvent<EnumeratorRequest>) => {
  const request = event.data;
  try {
    const outcome = enumerateBoards(request.vertical, request.horizontal, {
      sizes: request.sizes,
      modes: request.modes,
      limit: request.limit,
      requirePointSymmetry: request.requirePointSymmetry,
      allowUncheckedCells: request.allowUncheckedCells,
      onProgress: (explored, found, size) => post({ type: "progress", explored, found, size }),
      onResult: (candidate) => post({ type: "result", candidate }),
    });
    post({
      type: "done",
      explored: outcome.stats.exploredStates,
      truncated: outcome.truncated,
      skippedSizes: outcome.stats.skippedSizes,
    });
  } catch (error) {
    post({
      type: "error",
      message: error instanceof BoardEnumerationError ? error.message : `列挙中にエラーが発生しました: ${String(error)}`,
    });
  }
};
