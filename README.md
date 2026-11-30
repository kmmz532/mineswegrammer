# Mine Swegrammer
記述したC/C++コードを、browsercc（Clang/LLVMのWebAssemblyビルド）でブラウザ上でコンパイルし、WASI上で実行するViteプロジェクトである。

## 起動
Node.js 18以降を用意し、このディレクトリで次を実行する。

```sh
npm install
npm run dev
```

表示された localhost の URL をブラウザで開く。`file://` で `index.html` を直接開く方式には対応しない。

本番ビルド:

```sh
npm run build
npm run preview
```

初回はClang/LLDとsysrootを含むWASM（非圧縮で合計約95 MB）をダウンロードする。

## 構成
- `src/main.js`: 画面の制御と実行結果の表示
- `src/runner-worker.js`: browsercc によるコンパイルとWASI実行（Web Worker）
- `src/harness.c`: ゲーム本体の `main()`。ユーザーコードの後ろに連結する
- `src/sample.c`: エディタの初期コード
- `mine.h`: コンパイル時に仮想ファイルとして供給するヘッダ

## ユーザーコードの規約
`panelopen()` と必要な補助関数を定義する。`main()` はハーネスが提供するため、ユーザーコードには記述しない。

`panelopen(int panel[TATE][YOKO], int *x, int *y, int init)` の第4引数は初期化フラグである。初回の呼び出しだけ `1`、2回目以降は `0` が渡される。ターン番号ではない。

## 操作
- `Ctrl+Enter`（macOS は `Cmd+Enter`）: コンパイルして実行
- `Tab`: インデントを挿入
- 編集中のコードはブラウザに自動保存する。初期コードに戻すには、ブラウザのサイトデータを削除する。
