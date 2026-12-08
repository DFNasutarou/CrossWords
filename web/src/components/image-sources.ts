// 文中画像の表示用 URL。プロジェクトフォルダを開いているときだけ picture/ から読み込める。
import { createContext, useContext, useEffect, useState } from "react";

export type ImageMode = "none" | "opaque" | "all";

export type ImageSources = {
  get: (assetId: string, mode: ImageMode) => string | null;
};

const EMPTY: ImageSources = { get: () => null };
export const ImageSourcesContext = createContext<ImageSources>(EMPTY);

export function useImageSources(): ImageSources {
  return useContext(ImageSourcesContext);
}

type Asset = { path?: unknown };

async function readAsset(folder: FileSystemDirectoryHandle, path: string): Promise<Blob | null> {
  const parts = path.replace(/\\/g, "/").split("/").filter((part) => part && part !== ".");
  if (parts.length === 0 || parts.includes("..")) return null;
  try {
    let directory = folder;
    for (const part of parts.slice(0, -1)) directory = await directory.getDirectoryHandle(part);
    const handle = await directory.getFileHandle(parts[parts.length - 1]);
    return await handle.getFile();
  } catch {
    return null;
  }
}

// 黒塗り用の画像を作る：opaque は透明部分以外を黒、all は画像全体を黒
async function renderBlack(url: string, mode: "opaque" | "all"): Promise<string | null> {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) return null;
  if (mode === "opaque") {
    context.drawImage(image, 0, 0);
    context.globalCompositeOperation = "source-in";
  }
  context.fillStyle = "#000000";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

export function useLoadedImageSources(
  folder: FileSystemDirectoryHandle | null,
  assets: Record<string, unknown> | undefined,
): ImageSources {
  const [sources, setSources] = useState<ImageSources>(EMPTY);
  const assetKey = JSON.stringify(assets ?? {});

  useEffect(() => {
    if (!folder || !assets || Object.keys(assets).length === 0) {
      setSources(EMPTY);
      return;
    }
    let cancelled = false;
    const urls: string[] = [];
    (async () => {
      const table = new Map<string, string>();
      for (const [id, value] of Object.entries(assets)) {
        const path = (value as Asset)?.path;
        if (typeof path !== "string") continue;
        const blob = await readAsset(folder, path);
        if (!blob) continue;
        const url = URL.createObjectURL(blob);
        urls.push(url);
        table.set(`${id}:none`, url);
        for (const mode of ["opaque", "all"] as const) {
          const black = await renderBlack(url, mode);
          if (black) table.set(`${id}:${mode}`, black);
        }
      }
      if (!cancelled) setSources({ get: (id, mode) => table.get(`${id}:${mode}`) ?? null });
    })();
    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder, assetKey]);

  return sources;
}
