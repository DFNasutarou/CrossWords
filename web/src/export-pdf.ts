// 仕上がり画面を PDF にする（デスクトップ版「画面キャプチャ(PDF)」に相当）。
// ブラウザの印刷機能を使い、仕上がり画面と同じ大きさの1ページだけを印刷する。
// 印刷ダイアログで送信先を「PDF に保存」にすると、文字が選択できるベクター形式の PDF になる。
export function exportPdf(node: HTMLElement, fileName: string): void {
  const rect = node.getBoundingClientRect();
  const width = Math.ceil(node.scrollWidth || rect.width);
  const height = Math.ceil(node.scrollHeight || rect.height);

  const style = document.createElement("style");
  style.textContent = `@page { size: ${width}px ${height}px; margin: 0; }`;
  document.head.appendChild(style);
  const title = document.title;
  // Chrome / Edge は PDF のファイル名の初期値にページタイトルを使う
  document.title = fileName;
  document.body.classList.add("printing-preview");
  node.classList.add("exporting", "print-target");

  const cleanup = () => {
    style.remove();
    document.title = title;
    document.body.classList.remove("printing-preview");
    node.classList.remove("exporting", "print-target");
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
}
