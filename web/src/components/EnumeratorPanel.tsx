import { useEffect, useMemo, useRef, useState } from "react";
import { BLACK, type BoardCandidate } from "../model/board-enumerator";
import { computeNumbering, type NumberingMode } from "../model/numbering";
import { getCluePatterns, type ProjectData } from "../model/project";
import type { EnumeratorMessage, EnumeratorRequest } from "../enumerator.worker";

type Props = {
  data: ProjectData;
  onApply: (grid: number[][], mode: NumberingMode) => void;
};

type ModeChoice = "both" | NumberingMode;
type Status =
  | { kind: "idle" }
  | { kind: "running"; explored: number; size: number }
  | { kind: "done"; explored: number; truncated: boolean; skippedSizes: number[] }
  | { kind: "cancelled"; explored: number }
  | { kind: "error"; message: string };

const MODE_NAME: Record<NumberingMode, string> = { top_priority: "上優先", left_priority: "左優先" };
const formatPattern = (values: (number | string | null)[]) =>
  values.map((value) => (value === null ? "黒" : String(value))).join(" ");

// カギ番号から黒マス配置を探す（デスクトップ版「カギ番号から盤面を列挙」と同じ）
export function EnumeratorPanel({ data, onApply }: Props) {
  const initial = useMemo(() => getCluePatterns(data), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [vertical, setVertical] = useState(formatPattern(initial.vertical));
  const [horizontal, setHorizontal] = useState(formatPattern(initial.horizontal));
  const [minSize, setMinSize] = useState(4);
  const [maxSize, setMaxSize] = useState(9);
  const [modeChoice, setModeChoice] = useState<ModeChoice>("both");
  const [limit, setLimit] = useState(1000);
  const [noLimit, setNoLimit] = useState(false);
  const [symmetry, setSymmetry] = useState(true);
  const [unchecked, setUnchecked] = useState(true);
  const [results, setResults] = useState<BoardCandidate[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [applyMode, setApplyMode] = useState<NumberingMode | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  // 実行中の探索を止める関数（Worker の停止とタイマーの後始末）
  const stopRef = useRef<(() => void) | null>(null);
  const exploredRef = useRef(0);

  useEffect(() => () => stopRef.current?.(), []);

  const loadFromKeys = () => {
    const patterns = getCluePatterns(data);
    setVertical(formatPattern(patterns.vertical));
    setHorizontal(formatPattern(patterns.horizontal));
  };

  const start = () => {
    stopRef.current?.();
    const split = (text: string) => text.trim().split(/[\s,、，]+/).filter(Boolean);
    const request: EnumeratorRequest = {
      vertical: split(vertical),
      horizontal: split(horizontal),
      sizes: Array.from({ length: Math.max(0, maxSize - minSize + 1) }, (_, i) => minSize + i),
      modes: modeChoice === "both" ? ["top_priority", "left_priority"] : [modeChoice],
      limit: noLimit ? null : limit,
      requirePointSymmetry: symmetry,
      allowUncheckedCells: unchecked,
    };
    if (request.vertical.length === 0 || request.horizontal.length === 0) {
      setStatus({ kind: "error", message: "タテ・ヨコのカギ番号を入力してください" });
      return;
    }
    if (request.sizes.length === 0) {
      setStatus({ kind: "error", message: "盤面サイズの範囲が正しくありません" });
      return;
    }
    setResults([]);
    setSelected(null);
    setApplyMode(null);
    exploredRef.current = 0;
    setStatus({ kind: "running", explored: 0, size: request.sizes[0] });
    const worker = new Worker(new URL("../enumerator.worker.ts", import.meta.url), { type: "module" });
    // 結果は少しずつ届くので、まとめて画面に反映する
    let pending: BoardCandidate[] = [];
    const flush = () => {
      if (pending.length === 0) return;
      const batch = pending;
      pending = [];
      setResults((current) => [...current, ...batch]);
    };
    const timer = window.setInterval(flush, 200);
    const finish = () => {
      window.clearInterval(timer);
      flush();
      worker.terminate();
      if (stopRef.current === finish) stopRef.current = null;
    };
    stopRef.current = finish;
    worker.onmessage = (event: MessageEvent<EnumeratorMessage>) => {
      const message = event.data;
      switch (message.type) {
        case "progress":
          exploredRef.current = message.explored;
          setStatus({ kind: "running", explored: message.explored, size: message.size });
          break;
        case "result":
          pending.push(message.candidate);
          break;
        case "done":
          finish();
          setStatus({ kind: "done", explored: message.explored, truncated: message.truncated, skippedSizes: message.skippedSizes });
          break;
        case "error":
          finish();
          setStatus({ kind: "error", message: message.message });
          break;
      }
    };
    worker.onerror = (event) => {
      finish();
      setStatus({ kind: "error", message: `列挙中にエラーが発生しました: ${event.message}` });
    };
    worker.postMessage(request);
  };

  const cancel = () => {
    if (!stopRef.current) return;
    stopRef.current();
    setStatus({ kind: "cancelled", explored: exploredRef.current });
  };

  const running = status.kind === "running";
  const candidate = selected !== null ? results[selected] : null;
  const mode = applyMode ?? candidate?.numberings[0]?.mode ?? "top_priority";

  const select = (index: number) => {
    setSelected(index);
    setApplyMode(results[index].numberings[0]?.mode ?? null);
  };

  const apply = () => {
    if (!candidate) return;
    if (!window.confirm("今の盤面の黒マス配置を、選んだ候補で置き換えます。白マスの文字は残ります。よろしいですか？")) return;
    onApply(candidate.grid, mode);
  };

  return (
    <main className="layout enumerator-layout">
      <div className="column">
        <section className="panel">
          <h2>カギ番号から盤面を探す</h2>
          <p className="hint">
            番号は空白またはカンマで区切ります。黒塗りで見えない番号は「黒」（または ? ■）と入力します。
          </p>
          <label className="field">
            <span>タテのカギ番号</span>
            <input value={vertical} onChange={(event) => setVertical(event.target.value)} disabled={running} />
          </label>
          <label className="field">
            <span>ヨコのカギ番号</span>
            <input value={horizontal} onChange={(event) => setHorizontal(event.target.value)} disabled={running} />
          </label>
          <div className="row-buttons">
            <button type="button" onClick={loadFromKeys} disabled={running}>
              カギ欄から読み込む
            </button>
          </div>
          <div className="enumerator-options">
            <label>
              盤面サイズ
              <select value={minSize} onChange={(event) => setMinSize(Number(event.target.value))} disabled={running}>
                {[4, 5, 6, 7, 8, 9].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
              ～
              <select value={maxSize} onChange={(event) => setMaxSize(Number(event.target.value))} disabled={running}>
                {[4, 5, 6, 7, 8, 9].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
            <label>
              採番方式
              <select value={modeChoice} onChange={(event) => setModeChoice(event.target.value as ModeChoice)} disabled={running}>
                <option value="both">不明（上優先・左優先を両方探す）</option>
                <option value="top_priority">上優先</option>
                <option value="left_priority">左優先</option>
              </select>
            </label>
            <label>
              結果件数の上限
              <input
                type="number"
                min={1}
                value={limit}
                disabled={running || noLimit}
                onChange={(event) => setLimit(Math.max(1, Number(event.target.value) || 1))}
              />
            </label>
            <label className="flag">
              <input type="checkbox" checked={noLimit} onChange={(event) => setNoLimit(event.target.checked)} disabled={running} />
              上限なし（全部探す）
            </label>
            <label className="flag">
              <input type="checkbox" checked={symmetry} onChange={(event) => setSymmetry(event.target.checked)} disabled={running} />
              黒マスが点対称の盤面に限る
            </label>
            <label className="flag">
              <input type="checkbox" checked={unchecked} onChange={(event) => setUnchecked(event.target.checked)} disabled={running} />
              クロスしない1文字マスを許す（カギにならないマス）
            </label>
          </div>
          <div className="row-buttons">
            <button type="button" className="primary" onClick={start} disabled={running}>
              探す
            </button>
            <button type="button" onClick={cancel} disabled={!running}>
              中断
            </button>
          </div>
          <p className={`hint ${status.kind === "error" ? "warn" : ""}`} role="status">
            {statusText(status, results.length)}
          </p>
        </section>

        {candidate && (
          <section className="panel">
            <h2>選んだ候補（{results.indexOf(candidate) + 1}番目・{candidate.size}×{candidate.size}）</h2>
            <MiniBoard candidate={candidate} mode={mode} cellSize={36} />
            <div className="enumerator-apply">
              <label>
                反映時の採番方式
                <select value={mode} onChange={(event) => setApplyMode(event.target.value as NumberingMode)}>
                  {candidate.numberings.map((match) => (
                    <option key={match.mode} value={match.mode}>{MODE_NAME[match.mode]}</option>
                  ))}
                </select>
              </label>
              <button type="button" className="primary" onClick={apply}>
                この盤面を反映
              </button>
            </div>
          </section>
        )}
      </div>

      <div className="column">
        <section className="panel">
          <h2>候補（{results.length}件）</h2>
          {results.length === 0 ? (
            <p className="hint">ここに見つかった盤面が並びます。クリックで選択。</p>
          ) : (
            <div className="candidate-list">
              {results.slice(0, 500).map((result, index) => (
                <button
                  key={index}
                  type="button"
                  className={`candidate ${selected === index ? "active" : ""}`}
                  onClick={() => select(index)}
                  title={`${index + 1}番目 ${result.size}×${result.size}（${result.numberings.map((m) => MODE_NAME[m.mode]).join("・")}）`}
                >
                  <MiniBoard candidate={result} mode={result.numberings[0]?.mode ?? "top_priority"} cellSize={12} numbers={false} />
                  <span>{index + 1}</span>
                </button>
              ))}
            </div>
          )}
          {results.length > 500 && <p className="hint">先頭の500件だけ表示しています。</p>}
        </section>
      </div>
    </main>
  );
}

function statusText(status: Status, found: number) {
  switch (status.kind) {
    case "idle":
      return "条件を入れて「探す」を押してください。";
    case "running":
      return `探索中…（${status.size}×${status.size}、${status.explored.toLocaleString()} 状態、${found}件）`;
    case "cancelled":
      return `中断しました（${found}件）。`;
    case "error":
      return status.message;
    case "done": {
      const parts = [`${found}件見つかりました（${status.explored.toLocaleString()} 状態を探索）。`];
      if (status.truncated) parts.push("上限に達したので打ち切りました。");
      if (status.skippedSizes.length) parts.push(`${status.skippedSizes.join("・")} はカギ数が合わないため飛ばしました。`);
      return parts.join("");
    }
  }
}

function MiniBoard({
  candidate,
  mode,
  cellSize,
  numbers = true,
}: {
  candidate: BoardCandidate;
  mode: NumberingMode;
  cellSize: number;
  numbers?: boolean;
}) {
  const size = candidate.size;
  const black = candidate.grid.map((row) => row.map((cell) => cell === BLACK));
  const chars = candidate.grid.map((row) => row.map(() => ""));
  const numbering = numbers ? computeNumbering(black, chars, mode).numbers : null;
  return (
    <div className="mini-board" style={{ gridTemplateColumns: `repeat(${size}, ${cellSize}px)`, gridAutoRows: `${cellSize}px` }}>
      {candidate.grid.map((row, r) =>
        row.map((cell, c) => (
          <div key={`${r}-${c}`} className={`mini-cell ${cell === BLACK ? "black" : ""}`}>
            {numbering && numbering[r][c] !== null && <span>{numbering[r][c]}</span>}
          </div>
        )),
      )}
    </div>
  );
}
