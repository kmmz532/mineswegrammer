/*
 * コンパイル済みのWASMをWASI上で実行する。無限ループ時はメインスレッドがこのWorkerごと停止する。
 * stdin を指定した場合は標準入力として渡す（Go ではユーザーのコードを渡す）。
 * loadErrorCode を指定した場合、その終了コードはコードの読み込みエラーとして compile-error で返す。
 */
import { WASI, File, OpenFile, ConsoleStdout } from '@bjorn3/browser_wasi_shim';

self.onmessage = async ({ data }) => {
    const { jobId, module, games, stdin = '', args = [], loadErrorCode } = data;
    try {
        const outDecoder = new TextDecoder(), errDecoder = new TextDecoder();
        let stdout = '', stderr = '';
        const fds = [
            new OpenFile(new File(new TextEncoder().encode(stdin))),
            new ConsoleStdout(chunk => { stdout += outDecoder.decode(chunk, { stream: true }); }),
            new ConsoleStdout(chunk => { stderr += errDecoder.decode(chunk, { stream: true }); })
        ];
        /* 実行回数は argv[1]、args はその後ろの引数としてハーネスに渡す */
        const wasi = new WASI(['main', String(games), ...args.map(String)], [], fds);
        const instance = await WebAssembly.instantiate(module, {
            wasi_snapshot_preview1: wasi.wasiImport
        });

        /* 実行時エラー（範囲外アクセス等）でも、それまでの出力は結果として返す。 */
        let runtimeError = '';
        try {
            const code = wasi.start(instance);
            if (code === loadErrorCode) {
                self.postMessage({ jobId, type: 'compile-error', output: stderr || 'コードの読み込みに失敗しました。' });
                return;
            }
            if (code !== 0) runtimeError = `終了コード ${code} で終了しました。`;
        } catch (err) {
            runtimeError = `実行時エラー: ${err?.message || err}`;
        }
        const errors = [stderr, runtimeError].filter(Boolean).join('\n');
        self.postMessage({ jobId, type: 'result', output: stdout, errors });
    } catch (err) {
        self.postMessage({ jobId, type: 'error', output: String(err?.stack || err) });
    }
};
