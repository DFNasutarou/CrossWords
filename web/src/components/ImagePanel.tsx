import { useEffect, useMemo, useState } from "react";
import { getTextContent, textRefKey, type TextRef } from "../model/display";
import {
  BLACKOUT_LABELS,
  fitSize,
  getImageAssets,
  imageTargets,
  imageUsages,
  MAX_DISPLAY_SIZE,
  MIN_DISPLAY_SIZE,
  unusedAssetIds,
  type ImageBlackout,
  type InlineImage,
} from "../model/inline-images";
import { getPlainText, type ProjectData } from "../model/project";
import { useImageSources } from "./image-sources";

type Props = {
  data: ProjectData;
  canWrite: boolean; // プロジェクトフォルダを開いていて画像を書き込める
  busy: boolean;
  picked: { ref: TextRef; position: number } | null;
  picking: boolean;
  onStartPick: () => void;
  onRegister: (file: File) => Promise<string | null>; // 登録した画像の ID
  onRelink: (assetId: string, file: File) => void;
  onCleanup: () => void;
  onInsert: (ref: TextRef, image: Omit<InlineImage, "id">) => void;
  onUpdate: (ref: TextRef, id: string, patch: Partial<InlineImage>) => void;
  onRemove: (ref: TextRef, id: string) => void;
};

const BLACKOUTS = Object.entries(BLACKOUT_LABELS) as [ImageBlackout, string][];

function pickFile(onFile: (file: File) => void) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/png,image/jpeg,image/gif,image/webp,image/bmp";
  input.onchange = () => {
    const file = input.files?.[0];
    if (file) onFile(file);
  };
  input.click();
}

// 文中画像の登録・差し込み（デスクトップ版「画像の登録・差し込み」）
export function ImagePanel(props: Props) {
  const { data, canWrite, busy, picked, picking } = props;
  const sources = useImageSources();
  const assets = getImageAssets(data);
  const assetIds = Object.keys(assets);
  const targets = useMemo(() => imageTargets(data), [data]);
  const usages = imageUsages(data);
  const unused = unusedAssetIds(data);

  const [assetId, setAssetId] = useState<string>(assetIds[0] ?? "");
  const [targetKey, setTargetKey] = useState(textRefKey({ kind: "title" }));
  const [position, setPosition] = useState(0);
  const [height, setHeight] = useState(40);
  const [width, setWidth] = useState(40);
  const [keepAspect, setKeepAspect] = useState(true);
  const [blackout, setBlackout] = useState<ImageBlackout>("none");
  const [lineBreak, setLineBreak] = useState(false);

  const asset = assets[assetId];
  const target = targets.find((t) => textRefKey(t.ref) === targetKey) ?? targets[0];
  const textLength = Array.from(getPlainText(getTextContent(data, target.ref))).length;

  useEffect(() => {
    if (!assets[assetId] && assetIds.length) setAssetId(assetIds[0]);
  }, [assetId, assetIds, assets]);

  // 文をクリックして指定した位置を反映する
  useEffect(() => {
    if (!picked) return;
    setTargetKey(textRefKey(picked.ref));
    setPosition(picked.position);
  }, [picked]);

  // 画像を選び直したら、縦横比を保って幅を合わせる
  useEffect(() => {
    if (asset && keepAspect) setWidth(fitSize(asset, height).width);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId, asset?.width, asset?.height]);

  const chooseAsset = (id: string) => setAssetId(id);

  const changeHeight = (value: number) => {
    setHeight(value);
    if (asset && keepAspect) setWidth(fitSize(asset, value).width);
  };

  const register = () =>
    pickFile(async (file) => {
      const id = await props.onRegister(file);
      if (id) {
        setAssetId(id);
        setKeepAspect(true);
      }
    });

  const insert = () => {
    if (!asset) return;
    props.onInsert(target.ref, {
      asset_id: assetId,
      position: Math.min(position, textLength),
      width,
      height,
      blackout,
      line_break: lineBreak,
    });
  };

  const usageLabel = (ref: TextRef) => {
    const found = targets.find((t) => textRefKey(t.ref) === textRefKey(ref));
    if (found) return found.label;
    return ref.kind === "key" ? `${ref.direction === "row_key" ? "タテ" : "ヨコ"}${getPlainText(data.key[ref.direction][ref.index]?.key_name)}のカギ番号` : "文";
  };

  return (
    <section className="panel image-panel">
      <h2>文中画像</h2>
      {!canWrite && (
        <p className="hint warn">
          画像の登録には、プロジェクトフォルダを開くか「フォルダに保存…」でフォルダに保存してください。
          画像はフォルダ内の picture/inline/ に保存されます。
        </p>
      )}

      <div className="row-buttons">
        <button type="button" onClick={register} disabled={!canWrite || busy}>
          画像を登録…
        </button>
        <button type="button" onClick={props.onCleanup} disabled={!canWrite || busy || unused.length === 0}>
          未使用画像を整理（{unused.length}）
        </button>
      </div>

      {assetIds.length > 0 && (
        <div className="asset-list" role="listbox" aria-label="登録した画像">
          {assetIds.map((id) => {
            const source = sources.get(id, "none");
            const used = usages.filter((u) => u.image.asset_id === id).length;
            return (
              <div key={id} className={`asset ${id === assetId ? "active" : ""}`}>
                <button type="button" className="asset-thumb" onClick={() => chooseAsset(id)} title={assets[id].name}>
                  {source ? <img src={source} alt="" /> : <span className="inline-image-missing">画像なし</span>}
                </button>
                <span className="asset-name" title={assets[id].path}>
                  {assets[id].name}
                  <small>
                    {assets[id].width}×{assets[id].height}・{used ? `${used}か所` : "未使用"}
                  </small>
                </span>
                <button
                  type="button"
                  className="small"
                  disabled={!canWrite || busy}
                  onClick={() => pickFile((file) => props.onRelink(id, file))}
                  title="別の画像ファイルに置き換える（画像が見つからないときなど）"
                >
                  再リンク
                </button>
              </div>
            );
          })}
        </div>
      )}

      {asset && (
        <div className="image-insert">
          <h3>差し込む</h3>
          <label className="field">
            <span>差し込む文</span>
            <select value={textRefKey(target.ref)} onChange={(event) => setTargetKey(event.target.value)}>
              {targets.map((t) => (
                <option key={textRefKey(t.ref)} value={textRefKey(t.ref)}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <div className="image-fields">
            <label className="field">
              <span>位置（何文字目の後ろ・0で先頭）</span>
              <input
                type="number"
                min={0}
                max={textLength}
                value={Math.min(position, textLength)}
                onChange={(event) => setPosition(Math.max(0, Number(event.target.value) || 0))}
              />
            </label>
            <button type="button" className={picking ? "active" : ""} onClick={props.onStartPick}>
              {picking ? "右の文をクリック…" : "文をクリックして指定"}
            </button>
          </div>
          <div className="image-fields">
            <SizeField label="幅 px" value={width} onChange={(value) => { setWidth(value); setKeepAspect(false); }} />
            <SizeField label="高さ px" value={height} onChange={changeHeight} />
            <label className="flag">
              <input
                type="checkbox"
                checked={keepAspect}
                onChange={(event) => {
                  setKeepAspect(event.target.checked);
                  if (event.target.checked) setWidth(fitSize(asset, height).width);
                }}
              />
              縦横比を保つ
            </label>
          </div>
          <label className="field">
            <span>黒塗り（「文字の黒塗り」ONのとき）</span>
            <select value={blackout} onChange={(event) => setBlackout(event.target.value as ImageBlackout)}>
              {BLACKOUTS.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <label className="flag">
            <input type="checkbox" checked={lineBreak} onChange={(event) => setLineBreak(event.target.checked)} />
            画像の直後で改行する
          </label>
          <div className="row-buttons">
            <button type="button" className="primary" onClick={insert}>
              差し込む
            </button>
          </div>
        </div>
      )}

      {usages.length > 0 && (
        <div className="image-usages">
          <h3>差し込んだ画像</h3>
          {usages.map(({ ref, image }) => {
            const length = Array.from(getPlainText(getTextContent(data, ref))).length;
            const update = (patch: Partial<InlineImage>) => props.onUpdate(ref, image.id, patch);
            const source = sources.get(image.asset_id, "none");
            return (
              <div key={`${textRefKey(ref)}-${image.id}`} className="usage">
                <div className="usage-head">
                  {source ? <img src={source} alt="" /> : <span className="inline-image-missing">画像</span>}
                  <span>
                    {usageLabel(ref)}
                    <small>{assets[image.asset_id]?.name ?? "（未登録の画像）"}</small>
                  </span>
                  <button type="button" className="small danger" onClick={() => props.onRemove(ref, image.id)}>
                    外す
                  </button>
                </div>
                <div className="image-fields">
                  <label className="field">
                    <span>位置</span>
                    <input
                      type="number"
                      min={0}
                      max={length}
                      value={image.position}
                      onChange={(event) => update({ position: Math.max(0, Number(event.target.value) || 0) })}
                    />
                  </label>
                  <SizeField label="幅" value={image.width} onChange={(width) => update({ width })} />
                  <SizeField label="高さ" value={image.height} onChange={(height) => update({ height })} />
                </div>
                <div className="image-fields">
                  <select value={image.blackout} onChange={(event) => update({ blackout: event.target.value as ImageBlackout })} aria-label="黒塗り">
                    {BLACKOUTS.map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                  <label className="flag">
                    <input type="checkbox" checked={image.line_break} onChange={(event) => update({ line_break: event.target.checked })} />
                    直後で改行
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function SizeField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        min={MIN_DISPLAY_SIZE}
        max={MAX_DISPLAY_SIZE}
        value={value}
        onChange={(event) => {
          const number = Number(event.target.value);
          if (Number.isFinite(number) && number > 0) onChange(Math.min(MAX_DISPLAY_SIZE, number));
        }}
      />
    </label>
  );
}
