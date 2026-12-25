# Mine Swegrammer
記述したC/C++コードを、browsercc（Clang/LLVMのWebAssemblyビルド）でブラウザ上でコンパイルし、WASI上で実行するViteプロジェクトである。Goコードは、Yaegi（Goインタプリタ）をWASI向けにビルドしたランナーで実行する。

<img width="1385" height="839" alt="image" src="https://github.com/user-attachments/assets/ac0e9d0c-efc5-4d03-9ab3-1c72c3957855" />

## 起動
Node.js 18以降を用意し、このディレクトリで次を実行する

```sh
npm install
npm run dev
```

表示された localhost の URL をブラウザで開く

本番ビルドは次を実行する。

```sh
npm run build
npm run preview
```

初回はClang/LLDとsysrootを含むWASM（非圧縮で合計約95 MB）をダウンロードする

## 構成
- `src/main.js`: 画面の制御と実行結果の表示
- `src/compiler-worker.js`: browsercc のClang/LLDによるコンパイル（Web Worker）。WASMモジュール、sysroot、コンパイラ引数を保持し、2回目以降のコンパイルで再利用する
- `src/runner-worker.js`: コンパイル結果のWASI実行（Web Worker）。タイムアウト時はこのWorkerだけを停止する
- `src/harness.c`: minemain の動作と出力を再現する `main()`。ユーザーコードの後ろに連結する
- `src/sample.c`: エディタの初期コード
- `mine.h`: コンパイル時に仮想ファイルとして供給するヘッダ
- `go/`: Goランナーのソース。`src/harness.c` と同じ動作と出力で `panelopen` を呼び出す。`npm run build:go`（Go 1.24以降）で `src/generated/go-runner.wasm` を生成する
- `go/symbols/`: Goのコードから利用できる標準パッケージ（fmt、math、math/bits、math/rand、sort、slices、strings、strconv、errors）のシンボル。`yaegi extract` で生成する
- `sample/sample.go`: Goの初期コード

## ユーザーコードの規約
`panelopen()` と必要な補助関数を定義する。`main()` はハーネスが提供するため、ユーザーコードには記述しない

`panelopen(int panel[TATE][YOKO], int *x, int *y, int kazu)` の第4引数はターン番号である。範囲外または開封済みの座標を返した場合はエラーにならず、同じターン番号で再度呼び出される

Goでは `func panelopen(panel *[TATE][YOKO]int, x, y *int, kazu int)` を定義する。`TATE`、`YOKO`、`NUMB` などの定数はランナーが定義する

## 操作
- 言語: C（`-std=gnu17`、既定）、C++（`-std=c++17`）、Goを選択する。C は本体の実行環境（gcc）に合わせている
- 表示速度: 実時間のほか、マスを1つ開くごと（複数回実行では1ゲームごと）の表示間隔を選択できる。実行が完了した後に、盤面とログを順に再生する
- 実行中は実行ボタンが「停止」に変わり、実行を中断できる。実行時間の上限は5分（300秒）とする。範囲外または開封済みの座標を返し続けると、同じターンが繰り返されて上限に達する
- 盤面: 縦・横（2〜30）と爆弾数を指定する（既定は10×10、爆弾5個）。値はコンパイル時に `mine.h` の `TATE`、`YOKO`、`NUMB` へ反映し、ブラウザに保存する
- 実行回数: 1回のときは盤面とログを表示する。2回以上のときは成功回数と平均開示数を表示する（100回版・1万回版に相当）。上限は10000回
- `Ctrl+Enter`（macOS は `Cmd+Enter`）: コンパイルして実行。ログの末尾にコンパイルと実行の所要時間を表示する
- `Tab`: インデントを挿入
- コードと盤面の間の区切り線: ドラッグまたは左右キーで盤面側の幅を変更する（既定500 px）、幅はブラウザに保存する
- 編集中のコードはブラウザに自動保存する。初期コードに戻すには、ブラウザのサイトデータを削除する
