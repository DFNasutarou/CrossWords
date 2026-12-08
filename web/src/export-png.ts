// 仕上がり画面を PNG に書き出す（デスクトップ版の「画面キャプチャ」「高画質画面キャプチャ（2倍）」に相当）
import { toBlob } from "html-to-image";

export async function exportPng(node: HTMLElement, fileName: string, scale: number): Promise<void> {
  // 編集用の表示（ドラッグ中の仮の黒塗りなど）は書き出さない
  node.classList.add("exporting");
  try {
    const blob = await toBlob(node, { pixelRatio: scale, backgroundColor: "#ffffff", cacheBust: true });
    if (!blob) throw new Error("画像を作れませんでした。");
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
  } finally {
    node.classList.remove("exporting");
  }
}
