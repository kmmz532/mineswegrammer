/* コンパイル済みのWASMをWASI上で実行する。無限ループ時はメインスレッドがこのWorkerごと停止する。 */
import { WASI, File, OpenFile, ConsoleStdout } from '@bjorn3/browser_wasi_shim';

self.onmessage = async ({ data }) => {
    const { jobId, module, games } = data;
    try {
        const outDecoder = new TextDecoder(), errDecoder = new TextDecoder();
        let stdout = '', stderr = '';
        const fds = [
            new OpenFile(new File(new Uint8Array())),
            new ConsoleStdout(chunk => { stdout += outDecoder.decode(chunk, { stream: true }); }),
            new ConsoleStdout(chunk => { stderr += errDecoder.decode(chunk, { stream: true }); })
        ];
        /* 実行回数は argv[1] としてハーネスに渡す */
        const wasi = new WASI(['main', String(games)], [], fds);
        const instance = await WebAssembly.instantiate(module, {
            wasi_snapshot_preview1: wasi.wasiImport
        });

        /* 実行時エラー（範囲外アクセス等）でも、それまでの出力は結果として返す。 */
        let runtimeError = '';
        try {
            const code = wasi.start(instance);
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
