import { compile } from 'browsercc';
import { WASI, File, OpenFile, ConsoleStdout } from '@bjorn3/browser_wasi_shim';
import mineHeader from '../mine.h?raw';

/* ユーザーコードの後ろに連結する実行ハーネス。 */
import HARNESS from './harness.c?raw';

self.onmessage = async (event) => {
    const { source, jobId } = event.data;
    try {
        const result = await compile({
            source: source + '\n' + HARNESS,
            fileName: 'main.c',
            flags: ['-std=c++17', '-O2'],
            extraFiles: { 'mine.h': mineHeader }
        });
        if (!result.module) {
            self.postMessage({ jobId, type: 'compile-error', output: result.compileOutput || 'コンパイルに失敗しました。' });
            return;
        }
        const outDecoder = new TextDecoder(), errDecoder = new TextDecoder();
        let stdout = '', stderr = '';
        const fds = [
            new OpenFile(new File(new Uint8Array())),
            new ConsoleStdout(data => { stdout += outDecoder.decode(data, { stream: true }); }),
            new ConsoleStdout(data => { stderr += errDecoder.decode(data, { stream: true }); })
        ];
        const wasi = new WASI([], [], fds);
        const instance = await WebAssembly.instantiate(result.module, {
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
        self.postMessage({ jobId, type: 'result', output: stdout, errors, compileOutput: result.compileOutput });
    } catch (err) {
        self.postMessage({ jobId, type: 'error', output: String(err?.stack || err) });
    }
};
