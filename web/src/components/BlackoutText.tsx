import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { getSquares, snapSquare, type Square } from "../model/display";
import { getPlainText } from "../model/project";
import { useImageSources } from "./image-sources";

// デスクトップ版の文字は MS ゴシック（等幅）。黒塗り位置は「あ」の幅を1文字として計算する
export const TEXT_FONT = '"MS Gothic", "ＭＳ ゴシック", "Osaka-Mono", monospace';

export type InlineImage = {
  id: string;
  asset_id: string;
  position: number;
  width: number;
  height: number;
  blackout: "none" | "opaque" | "all";
  line_break: boolean;
};

export function getInlineImages(content: unknown, textLength: number): InlineImage[] {
  if (!Array.isArray(content)) return [];
  for (const value of content.slice(1)) {
    if (value && typeof value === "object" && !Array.isArray(value) && Array.isArray((value as { inline_images?: unknown }).inline_images)) {
      return ((value as { inline_images: Record<string, unknown>[] }).inline_images)
        .map((image) => ({
          id: String(image.id ?? ""),
          asset_id: String(image.asset_id ?? ""),
          position: Math.min(Math.max(0, Math.floor(Number(image.position) || 0)), textLength),
          width: clampSize(image.width),
          height: clampSize(image.height),
          blackout: (["none", "opaque", "all"].includes(String(image.blackout)) ? image.blackout : "none") as InlineImage["blackout"],
          line_break: Boolean(image.line_break),
        }))
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
    }
  }
  return [];
}

function clampSize(value: unknown) {
  return Math.min(800, Math.max(8, Math.floor(Number(value) || 80)));
}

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
  const [drag, setDrag] = useState<{ start: number; current: number } | null>(null);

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

  const localX = (event: PointerEvent) => {
    const rect = labelRef.current!.getBoundingClientRect();
    return event.clientX - rect.left;
  };

  const handlers = editable
    ? {
        onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const x = localX(event);
          setDrag({ start: x, current: x });
        },
        onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
          if (!drag) return;
          setDrag({ ...drag, current: localX(event) });
        },
        onPointerUp: () => {
          if (!drag) return;
          setDrag(null);
          // ほぼ動かさないクリックは追加しない（黒塗りの削除はクリックで行う）
          if (Math.abs(drag.current - drag.start) < 3 || chars.length === 0) return;
          const square = snapSquare(textX(drag.start), textX(drag.current), unit, chars.length);
          if (square[0][0] !== square[0][1]) onAddSquare?.(square);
        },
        onPointerCancel: () => setDrag(null),
      }
    : {};

  const ghost =
    drag && Math.abs(drag.current - drag.start) >= 3 && chars.length > 0
      ? snapSquare(textX(drag.start), textX(drag.current), unit, chars.length)
      : null;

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
      className={`blackout-text ${editable ? "editable" : ""} ${className ?? ""}`}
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
                title={editable ? "クリックで黒塗りを消す" : undefined}
                onPointerDown={
                  editable
                    ? (event) => {
                        event.stopPropagation();
                      }
                    : undefined
                }
                onClick={editable ? () => onRemoveSquare?.(index) : undefined}
              />
            );
          })}
        {ghost && <span className="blackout-rect ghost" style={rectStyle(ghost) ?? undefined} />}
        </span>
      </div>
    </div>
  );
}
