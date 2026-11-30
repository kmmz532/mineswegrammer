# Mine Swegrammer
Clang/LLVMをWebAssemblyで実行する browsercc を使用します。初回はコンパイラ一式（数十MB）の読み込みが発生します。
ユーザーのC/C++を browsercc (Clang/LLVM WebAssembly build) でコンパイルし、WASI上で実行するViteプロジェクトです。

## 起動

Node.js 18以降を用意し、このフォルダで:

```sh
npm install
npm run dev
```

表示された localhost URL をブラウザで開いてください。`file://` で index.html を直接開く方式ではありません。

本番ビルド:

```sh
npm run build
npm run preview
```

初回はClang/LLDとsysrootを含む大きなWASM（非圧縮合計約95MB）がダウンロードされる。

## 構成
- `src/main.js`: 画面・ゲーム結果表示
- `src/runner-worker.js`: browserccによるCコンパイルとWASI実行
- `mine.h`: コンパイル時に仮想ファイルとして供給

実装コードは `panelopen()` と必要な補助関数を定義してください。ゲーム側の `main()` は実行ハーネスが追加するため、ユーザーコード側には書かないでください。

`panelopen(int panel[TATE][YOKO], int *x, int *y, int init)` の第4引数は初期化フラグです。初回の呼び出しだけ `1`、2回目以降は `0` が渡されます。ターン番号ではありません。
