import { useEffect, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { Square } from "../model/display";

type Props = {
  chars: string[];
  index: number; // 拡大している文字の位置（0 始まり）
  squares: Square[]; // この文の黒塗りすべて（削除はこの並びの番号で行う）
  fontFamily: string;
  fontSize: number; // pt（元の文字サイズ）
  unit: number; // 元の1文字の幅（px）
  lineHeight: number; // 元の文の高さ（px）。黒塗りの縦 0～10 はこの高さ全体
  color: string;
  blackColor: string;
  onIndexChange: (index: number) => void;
  onAddSquare: (square: Square) => void;
  onRemoveSquare: (index: number) => void;
  onClose: () => void;
};

const BOX_HEIGHT = 320; // 拡大表示の高さ（px）

// 1文字を拡大して、1/10 マス単位で黒塗りを指定する画面
export function ZoomBlackout(props: Props) {
  const { chars, index, squares, unit, lineHeight } = props;
  const scale = BOX_HEIGHT / Math.max(1, lineHeight);
  const width = unit * scale;
  const base = index * 10; // この文字の左端（黒塗りの横座標）
  // 複数行の文では、文字のある行の位置に描く（黒塗りの縦 0～10 は文全体の高さ）
  const lineNumber = chars.slice(0, index).filter((char) => char === "\n").length;
  const singleLine = ((props.fontSize * 4) / 3) * 1.25;
  const [drag, setDrag] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") props.onClose();
      if (event.key === "ArrowLeft" && index > 0) props.onIndexChange(index - 1);
      if (event.key === "ArrowRight" && index < chars.length - 1) props.onIndexChange(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, chars.length, props]);

  // 画面上の位置を 0～10 の格子点に丸める
  const gridPoint = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const clamp = (value: number) => Math.min(10, Math.max(0, Math.round(value * 10)));
    return {
      x: clamp((event.clientX - rect.left) / rect.width),
      y: clamp((event.clientY - rect.top) / rect.height),
    };
  };

  const dragSquare = drag && drag.x1 !== drag.x2 && drag.y1 !== drag.y2
    ? ([
        [base + Math.min(drag.x1, drag.x2), base + Math.max(drag.x1, drag.x2)],
        [Math.min(drag.y1, drag.y2), Math.max(drag.y1, drag.y2)],
      ] as Square)
    : null;

  // この文字にかかる部分だけを、拡大枠の中の割合（%）で表す
  const partStyle = (square: Square) => {
    const [[x1, x2], [y1, y2]] = square;
    const left = Math.max(Math.min(x1, x2), base);
    const right = Math.min(Math.max(x1, x2), base + 10);
    const top = Math.max(0, Math.min(y1, y2));
    const bottom = Math.min(10, Math.max(y1, y2));
    if (left >= right || top >= bottom) return null;
    return {
      left: `${(left - base) * 10}%`,
      width: `${(right - left) * 10}%`,
      top: `${top * 10}%`,
      height: `${(bottom - top) * 10}%`,
    };
  };

  return createPortal(
    <div className="zoom-backdrop" onPointerDown={(event) => event.target === event.currentTarget && props.onClose()}>
      <div className="zoom-dialog" role="dialog" aria-label="1文字を拡大して黒塗り">
        <div className="zoom-head">
          <h2>拡大して黒塗り（{index + 1}文字目）</h2>
          <button type="button" onClick={props.onClose}>閉じる</button>
        </div>
        <p className="hint">
          マス目に沿ってドラッグすると、その範囲が黒塗りになります。黒塗りをクリックすると消えます（文字をまたぐ黒塗りは全体が消えます）。
        </p>
        <div className="zoom-stage">
          <button type="button" onClick={() => props.onIndexChange(index - 1)} disabled={index <= 0} aria-label="前の文字">
            ◀
          </button>
          <div
            className="zoom-box"
            style={{ width, height: BOX_HEIGHT }}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              const { x, y } = gridPoint(event);
              setDrag({ x1: x, y1: y, x2: x, y2: y });
            }}
            onPointerMove={(event) => {
              if (!drag) return;
              const { x, y } = gridPoint(event);
              setDrag({ ...drag, x2: x, y2: y });
            }}
            onPointerUp={() => {
              if (dragSquare) props.onAddSquare(dragSquare);
              setDrag(null);
            }}
            onPointerCancel={() => setDrag(null)}
          >
            {/* 元の文字と同じ書式で描いて拡大する（黒塗り位置が本番の表示と一致する） */}
            <div
              className="zoom-glyph"
              style={{
                fontFamily: props.fontFamily,
                fontSize: `${props.fontSize}pt`,
                color: props.color,
                width: unit,
                height: singleLine,
                top: lineNumber * singleLine * scale,
                transform: `scale(${scale})`,
              }}
            >
              {chars[index]}
            </div>
            {squares.map((square, squareIndex) => {
              const style = partStyle(square);
              if (!style) return null;
              return (
                <span
                  key={squareIndex}
                  className="zoom-rect"
                  style={{ ...style, background: props.blackColor }}
                  title="クリックで消す"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => props.onRemoveSquare(squareIndex)}
                />
              );
            })}
            {dragSquare && <span className="zoom-rect ghost" style={partStyle(dragSquare) ?? undefined} />}
            <div className="zoom-grid" />
          </div>
          <button
            type="button"
            onClick={() => props.onIndexChange(index + 1)}
            disabled={index >= chars.length - 1}
            aria-label="次の文字"
          >
            ▶
          </button>
        </div>
        <p className="zoom-strip" aria-label="文の中の位置">
          {chars.map((char, i) => (
            <button key={i} type="button" className={i === index ? "active" : ""} onClick={() => props.onIndexChange(i)}>
              {char === " " || char === "\n" ? "␣" : char}
            </button>
          ))}
        </p>
      </div>
    </div>,
    document.body,
  );
}
