import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { getInlineImages } from "../model/inline-images";
import { fineSquare, getSquares, snapSquare, type Square } from "../model/display";
import { getPlainText } from "../model/project";
import { useImageSources } from "./image-sources";
import { ZoomBlackout } from "./ZoomBlackout";

// デスクトップ版の文字は MS ゴシック（等幅）。黒塗り位置は「あ」の幅を1文字として計算する
export const TEXT_FONT = '"MS Gothic", "ＭＳ ゴシック", "Osaka-Mono", monospace';

export { getInlineImages, type InlineImage } from "../model/inline-images";

const unitCache = new Map<string, number>();
// 「あ」1文字の幅（px）
export function measureUnit(fontSizePt: number): number {
  const key = String(fontSizePt);
  const cached = unitCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return (fontSizePt * 4) / 3;
  context.font = `${fontSizePt}pt ${TEXT_FONT}`;
  const width = context.measureText("あ").width || (fontSizePt * 4) / 3;
  unitCache.set(key, width);
  return width;
}

type Props = {
  content: unknown;
  fontSize: number; // pt
  minWidth?: number;
  color: string;
  blackColor: string;
  black: boolean; // 黒塗りを表示する
  editable: boolean; // ドラッグで黒塗りを追加・クリックで削除できる
  onPick?: (position: number) => void; // 指定中なら、クリックした文字位置（0 で先頭）を返す
  fine?: boolean; // 細かく黒塗り：ドラッグした矩形（1/10 単位）で黒塗りする。文字のクリックで拡大画面を開く
  margin?: [number, number, number, number];
  onAddSquare?: (square: Square) => void;
  onRemoveSquare?: (index: number) => void;
  className?: string;
  style?: CSSProperties;
};

export function BlackoutText({
  content,
  fontSize,
  minWidth = 0,
  color,
  blackColor,
  black,
  editable,
  fine = false,
  onPick,
  margin = [0, 0, 0, 0],
  onAddSquare,
  onRemoveSquare,
  className,
  style,
}: Props) {
  const text = getPlainText(content);
  const chars = Array.from(text);
  const images = getInlineImages(content, chars.length);
  const squares = getSquares(content);
  const unit = measureUnit(fontSize);
  const sources = useImageSources();
  const labelRef = useRef<HTMLDivElement>(null);
  type Drag = { start: number; current: number; startY: number; currentY: number };
  const [drag, setDrag] = useState<Drag | null>(null);
  // 拡大して黒塗りする文字（細かく黒塗りのとき、文字をクリックで開く）
  const [zoom, setZoom] = useState<{ index: number; lineHeight: number } | null>(null);

  // 画像の幅を除いた「本文上の横位置」に変換する（デスクトップ版 _text_x_from_display_x）
  const textX = (displayX: number) => {
    let offset = 0;
    for (const image of images) {
      const start = image.position * unit + offset;
      const end = start + image.width;
      if (displayX < start) break;
      if (displayX <= end) return image.position * unit;
      offset += image.width;
    }
    return displayX - offset;
  };

  const imageWidthBefore = (textUnit: number, includeBoundary: boolean) =>
    images.reduce((sum, image) => {
      const imageUnit = image.position * 10;
      return imageUnit < textUnit || (includeBoundary && imageUnit === textUnit) ? sum + image.width : sum;
    }, 0);

  const rectStyle = (square: Square): CSSProperties | null => {
    const [[x1, x2], [y1, y2]] = square;
    if (x1 >= x2) return null;
    const left = (unit * x1) / 10 + imageWidthBefore(x1, true);
    const right = (unit * x2) / 10 + imageWidthBefore(x2, false);
    const top = Math.min(y1, y2);
    const bottom = Math.max(y1, y2);
    return {
      left: Math.max(0, left),
      width: Math.max(0, right - Math.max(0, left)),
      top: `${Math.max(0, top) * 10}%`,
      height: `${(Math.min(10, bottom) - Math.max(0, top)) * 10}%`,
    };
  };

  const localPoint = (event: PointerEvent) => {
    const rect = labelRef.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const moved = (value: Drag) =>
    Math.abs(value.current - value.start) >= 3 || (fine && Math.abs(value.currentY - value.startY) >= 3);

  // ドラッグ範囲を黒塗りの範囲に変換する
  const squareFromDrag = (value: Drag): Square | null => {
    if (chars.length === 0 || !moved(value)) return null;
    if (fine) {
      const height = labelRef.current?.getBoundingClientRect().height ?? 0;
      return fineSquare(textX(value.start), textX(value.current), value.startY, value.currentY, unit, chars.length, height);
    }
    const square = snapSquare(textX(value.start), textX(value.current), unit, chars.length);
    return square[0][0] !== square[0][1] ? square : null;
  };

  const handlers = onPick
    ? {
        onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
          if (event.button !== 0) return;
          const position = Math.round(textX(localPoint(event).x) / unit);
          onPick(Math.min(Math.max(0, position), chars.length));
        },
      }
    : editable
    ? {
        onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const { x, y } = localPoint(event);
          setDrag({ start: x, current: x, startY: y, currentY: y });
        },
        onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
          if (!drag) return;
          const { x, y } = localPoint(event);
          setDrag({ ...drag, current: x, currentY: y });
        },
        onPointerUp: () => {
          if (!drag) return;
          setDrag(null);
          // ほぼ動かさないクリックは追加しない（黒塗りの削除はクリックで行う）
          const square = squareFromDrag(drag);
          if (square) {
            onAddSquare?.(square);
          } else if (fine && !moved(drag)) {
            // 細かく黒塗りでは、クリックした文字を拡大して指定する
            const index = Math.floor(textX(drag.start) / unit);
            const lineHeight = labelRef.current?.getBoundingClientRect().height ?? 0;
            if (index >= 0 && index < chars.length && lineHeight > 0) setZoom({ index, lineHeight });
          }
        },
        onPointerCancel: () => setDrag(null),
      }
    : {};

  const ghost = drag ? squareFromDrag(drag) : null;

  // 本文と差し込み画像を順に並べる
  const pieces: React.ReactNode[] = [];
  let cursor = 0;
  images.forEach((image) => {
    pieces.push(chars.slice(cursor, image.position).join(""));
    cursor = image.position;
    const mode = black ? image.blackout : "none";
    const source = sources.get(image.asset_id, mode);
    pieces.push(
      <span key={image.id} className="inline-image-wrap">
        {source ? (
          <img src={source} width={image.width} height={image.height} alt="" draggable={false} />
        ) : (
          <span className="inline-image-missing" style={{ width: image.width, height: image.height }}>
            画像
          </span>
        )}
        {image.line_break && <br />}
      </span>,
    );
  });
  pieces.push(chars.slice(cursor).join(""));

  return (
    <div
      className={`blackout-text ${editable || onPick ? "editable" : ""} ${onPick ? "picking" : ""} ${className ?? ""}`}
      style={{
        padding: `${margin[1]}px ${margin[2]}px ${margin[3]}px ${margin[0]}px`,
        ...style,
      }}
    >
      <div
        ref={labelRef}
        className="blackout-label"
        style={{ fontFamily: TEXT_FONT, fontSize: `${fontSize}pt`, minWidth, color }}
        {...handlers}
      >
        {pieces}
        {text.length === 0 && images.length === 0 && "​"}
        {/* 黒塗りは文の表示範囲内に収める（デスクトップ版 blackout_rect のクランプ） */}
        <span className="blackout-layer">
        {black &&
          squares.map((square, index) => {
            const rect = rectStyle(square);
            if (!rect) return null;
            return (
              <span
                key={index}
                className="blackout-rect"
                style={{ ...rect, background: blackColor }}
                title={editable && !onPick ? (fine ? "クリックで拡大して編集" : "クリックで黒塗りを消す") : undefined}
                onPointerDown={
                  editable && !onPick && !fine
                    ? (event) => {
                        event.stopPropagation();
                      }
                    : undefined
                }
                onClick={editable && !onPick && !fine ? () => onRemoveSquare?.(index) : undefined}
              />
            );
          })}
        {ghost && <span className="blackout-rect ghost" style={rectStyle(ghost) ?? undefined} />}
        </span>
      </div>
      {zoom && editable && fine && chars.length > 0 && (
        <ZoomBlackout
          chars={chars}
          index={Math.min(zoom.index, chars.length - 1)}
          squares={squares}
          fontFamily={TEXT_FONT}
          fontSize={fontSize}
          unit={unit}
          lineHeight={zoom.lineHeight}
          color={color}
          blackColor={blackColor}
          onIndexChange={(index) => setZoom({ ...zoom, index: Math.min(Math.max(0, index), chars.length - 1) })}
          onAddSquare={(square) => onAddSquare?.(square)}
          onRemoveSquare={(index) => onRemoveSquare?.(index)}
          onClose={() => setZoom(null)}
        />
      )}
    </div>
  );
}
