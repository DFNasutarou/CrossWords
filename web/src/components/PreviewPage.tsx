import { forwardRef } from "react";
import {
  getFlag,
  getFormat,
  type Square,
  type TextRef,
} from "../model/display";
import {
  CELL_BLACK,
  CELL_DOUBLE,
  getBoardNumbers,
  getDisplayCell,
  getFinalMarkLabels,
  getPlainText,
  toDataPosition,
  type KeyDirection,
  type ProjectData,
} from "../model/project";
import { BlackoutText } from "./BlackoutText";

type Props = {
  data: ProjectData;
  fine: boolean; // 細かく黒塗り（文字の一部を隠す）
  onPick?: (ref: TextRef, position: number) => void; // 文中画像の差し込み位置をクリックで指定中
  onAddSquare: (ref: TextRef, square: Square) => void;
  onRemoveSquare: (ref: TextRef, index: number) => void;
};

// デスクトップ版の画面（キャプチャされる範囲）と同じ並び：指示文、その下に盤とカギ
export const PreviewPage = forwardRef<HTMLDivElement, Props>(function PreviewPage(
  { data, fine, onPick, onAddSquare, onRemoveSquare },
  ref,
) {
  const black = getFlag(data, "black");
  const titleFormat = getFormat(data, "format_title");
  const headingFormat = getFormat(data, "format_key_title");
  const numberFormat = getFormat(data, "format_key_set");
  const textFormat = getFormat(data, "format_key_text");
  const answerFormat = getFormat(data, "format_key_answer");
  // デスクトップ版はカギ文の文字色を黒塗りの色にも使う
  const blackColor = textFormat.color;

  const textProps = (textRef: TextRef) => ({
    black,
    editable: black,
    fine,
    onPick: onPick ? (position: number) => onPick(textRef, position) : undefined,
    blackColor,
    onAddSquare: (square: Square) => onAddSquare(textRef, square),
    onRemoveSquare: (index: number) => onRemoveSquare(textRef, index),
  });

  // 表示順はデスクトップ版 KeyWidget._reset_key_position と同じ
  type Section = { direction: KeyDirection; heading: "row_title" | "col_title" };
  let first: Section = { direction: "row_key", heading: "row_title" };
  let second: Section = { direction: "col_key", heading: "col_title" };
  if (data.key.key_sort) [first, second] = [second, first];
  const headings = data.key.key_trans ? [second.heading, first.heading] : [first.heading, second.heading];

  const renderSection = (section: Section, heading: "row_title" | "col_title") => {
    const keys = data.key[section.direction]
      .map((key, index) => ({ key, index }))
      .filter(({ key }) => getPlainText(key.key_name) !== "");
    return (
      <div className="preview-section" key={section.direction}>
        <BlackoutText
          content={data.key[heading]}
          fontSize={headingFormat.size}
          minWidth={headingFormat.width}
          color={headingFormat.color}
          margin={headingFormat.margin}
          {...textProps({ kind: "heading", which: heading })}
        />
        <div className="preview-spacer" />
        {keys.map(({ key, index }) => (
          <div className="preview-key" key={index}>
            {getFlag(data, "show_key") && (
              <BlackoutText
                content={key.key_name}
                fontSize={numberFormat.size}
                minWidth={numberFormat.width}
                color={numberFormat.color}
                margin={numberFormat.margin}
                {...textProps({ kind: "key", direction: section.direction, index, field: "key_name" })}
              />
            )}
            {getFlag(data, "show_text") && (
              <BlackoutText
                content={key.text}
                fontSize={textFormat.size}
                minWidth={textFormat.width}
                color={textFormat.color}
                margin={textFormat.margin}
                {...textProps({ kind: "key", direction: section.direction, index, field: "text" })}
              />
            )}
            {getFlag(data, "show_ans") && (
              <span
                className="preview-answer"
                style={{
                  fontSize: `${answerFormat.size}pt`,
                  color: answerFormat.color,
                }}
              >
                {key.answer}
              </span>
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="preview-page" ref={ref}>
      {getFlag(data, "show_title") && (
        <div className="preview-title">
          <BlackoutText
            content={data.title_text}
            fontSize={titleFormat.size}
            minWidth={titleFormat.width}
            color={titleFormat.color}
            margin={titleFormat.margin}
            {...textProps({ kind: "title" })}
          />
        </div>
      )}
      <div className="preview-body">
        <PreviewBoard data={data} />
        <div className="preview-keys">
          {renderSection(first, headings[0])}
          <div className="preview-spacer" />
          {renderSection(second, headings[1])}
        </div>
      </div>
    </div>
  );
});

function PreviewBoard({ data }: { data: ProjectData }) {
  const format = getFormat(data, "format_board");
  const size = data.cell.board_size;
  const [left, top, right, bottom] = format.margin;
  // デスクトップ版 CellBoard.resize：盤の高さ（size）からマージンを除いた正方形に収める
  const content = Math.max(1, Math.min(format.size - top - bottom, format.size - left - right));
  const cell = Math.max(1, Math.floor(content / size));
  const boardBlack = getFlag(data, "board_black");
  const showNumber = getFlag(data, "board_number");
  const showText = getFlag(data, "board_text");
  const numbers = getBoardNumbers(data);
  const marks = getFinalMarkLabels(data);
  const markFormat = getFormat(data, "format_final_mark");
  const color = format.color;

  return (
    <div className="preview-board-wrap" style={{ height: format.size, padding: `${top}px ${right}px ${bottom}px ${left}px` }}>
      <div className="preview-board" style={{ gridTemplateColumns: `repeat(${size}, ${cell}px)`, gridAutoRows: `${cell}px` }}>
        {Array.from({ length: size }, (_, row) =>
          Array.from({ length: size }, (_, col) => {
            const value = getDisplayCell(data, row, col);
            const isBlack = boardBlack || value.state === CELL_BLACK;
            const [dr, dc] = toDataPosition(data, row, col);
            const number = numbers[dr][dc];
            const mark = marks[dr][dc];
            const inset = Math.max(1, Math.floor((cell * 8) / 100));
            return (
              <div
                key={`${row}-${col}`}
                className="preview-cell"
                style={{ background: isBlack ? color : "#ffffff", borderColor: color }}
              >
                {!isBlack && value.state === CELL_DOUBLE && (
                  <span className="preview-double" style={{ inset, borderColor: color }} />
                )}
                {!isBlack && showNumber && number !== null && (
                  <span className="preview-number" style={{ fontSize: `${Math.floor((cell * 20) / 100)}pt` }}>
                    {number}
                  </span>
                )}
                {!isBlack && mark && (
                  <span
                    className="preview-mark"
                    style={{ fontSize: `${Math.max(1, Math.floor((cell * markFormat.size) / 100))}pt`, color: markFormat.color }}
                  >
                    {mark}
                  </span>
                )}
                {!isBlack && showText && value.charactor && (
                  <span className="preview-char" style={{ fontSize: `${Math.floor((cell * 60) / 100)}pt` }}>
                    {value.charactor}
                  </span>
                )}
              </div>
            );
          }),
        )}
      </div>
    </div>
  );
}
