import { useState } from "react";
import {
  DISPLAY_FLAGS,
  FORMAT_SECTIONS,
  getFlag,
  getFormat,
  type DisplayFlag,
  type Format,
  type FormatKey,
} from "../model/display";
import type { ProjectData } from "../model/project";

type Props = {
  data: ProjectData;
  onToggle: (flag: DisplayFlag) => void;
  onFormat: (key: FormatKey, values: Partial<Format>) => void;
  onTranspose: () => void;
  onKeySort: () => void;
  onExport: (scale: number) => void;
  exporting: boolean;
  hasImages: boolean;
  imagesAvailable: boolean;
};

export function DisplayPanel({
  data,
  onToggle,
  onFormat,
  onTranspose,
  onKeySort,
  onExport,
  exporting,
  hasImages,
  imagesAvailable,
}: Props) {
  const [openFormat, setOpenFormat] = useState<FormatKey | null>(null);
  return (
    <div className="column display-panel">
      <section className="panel">
        <h2>画像に保存</h2>
        <div className="row-buttons">
          <button type="button" className="primary" onClick={() => onExport(1)} disabled={exporting}>
            PNGで保存
          </button>
          <button type="button" onClick={() => onExport(2)} disabled={exporting}>
            高画質（2倍）
          </button>
        </div>
        {hasImages && !imagesAvailable && (
          <p className="hint warn">
            文中画像を表示するには「フォルダを開く」でプロジェクトフォルダを開いてください（今は枠だけ表示）。
          </p>
        )}
      </section>

      <section className="panel">
        <h2>表示</h2>
        <div className="flag-list">
          {DISPLAY_FLAGS.map(({ flag, label, hint }) => (
            <label key={flag} className="flag" title={hint}>
              <input type="checkbox" checked={getFlag(data, flag)} onChange={() => onToggle(flag)} />
              {label}
            </label>
          ))}
        </div>
        {getFlag(data, "black") && (
          <p className="hint">
            文字をドラッグすると、その範囲が文字単位で黒塗りになります。黒塗りをクリックすると消えます。
          </p>
        )}
        <div className="row-buttons">
          <button type="button" onClick={onTranspose}>盤の転置（縦横変換）</button>
          <button type="button" onClick={onKeySort}>タテヨコカギ入れ替え</button>
        </div>
      </section>

      <section className="panel">
        <h2>書式</h2>
        {FORMAT_SECTIONS.map((section) => {
          const format = getFormat(data, section.key);
          const open = openFormat === section.key;
          return (
            <div key={section.key} className="format-section">
              <button
                type="button"
                className="format-toggle"
                aria-expanded={open}
                onClick={() => setOpenFormat(open ? null : section.key)}
              >
                <span>{open ? "▾" : "▸"} {section.label}</span>
                <span className="format-summary">
                  {format.size}
                  <span className="swatch" style={{ background: format.color }} />
                </span>
              </button>
              {open && (
                <div className="format-fields">
                  <NumberField
                    label={section.sizeLabel}
                    value={format.size}
                    min={1}
                    onChange={(size) => onFormat(section.key, { size })}
                  />
                  {section.widthLabel && (
                    <NumberField
                      label={section.widthLabel}
                      value={format.width}
                      min={0}
                      onChange={(width) => onFormat(section.key, { width })}
                    />
                  )}
                  <label className="field">
                    <span>{section.key === "format_board" ? "線と黒マスの色" : "文字色"}</span>
                    <input
                      type="color"
                      value={format.color}
                      onChange={(event) => onFormat(section.key, { color: event.target.value })}
                    />
                  </label>
                  <div className="field">
                    <span>余白（左・上・右・下 px）</span>
                    <div className="margin-inputs">
                      {format.margin.map((value, index) => (
                        <input
                          key={index}
                          type="number"
                          value={value}
                          onChange={(event) => {
                            const margin = [...format.margin] as Format["margin"];
                            margin[index] = Number(event.target.value) || 0;
                            onFormat(section.key, { margin });
                          }}
                          aria-label={["左", "上", "右", "下"][index]}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        min={min}
        value={value}
        onChange={(event) => {
          const number = Number(event.target.value);
          if (Number.isFinite(number) && number >= min) onChange(number);
        }}
      />
    </label>
  );
}
