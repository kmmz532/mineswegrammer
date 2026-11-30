/*
 * browsercc の compile() は呼び出しごとに clang.wasm / lld.wasm のコンパイル、
 * sysroot の取得と展開、Clang ドライバの起動を繰り返す。
 * このWorkerではそれらを一度だけ行い、2回目以降のコンパイルで再利用する。
 */
import { Clang, LLD, tarContents } from 'browsercc';
import clangWasmUrl from 'browsercc/dist/clang.wasm?url';
import lldWasmUrl from 'browsercc/dist/lld.wasm?url';
import sysrootUrl from 'browsercc/dist/sysroot.tar?url';
import mineHeader from '../mine.h?raw';
import HARNESS from './harness.c?raw';

const FILE_NAME = 'main.c';
const FLAGS = ['-std=c++17', '-O2'];
const EXTRA_FILES = { 'mine.h': new TextEncoder().encode(mineHeader) };

let toolchainPromise = null;
/* 直前にコンパイルしたソースと結果。同じコードの再実行ではコンパイルを省略する。 */
let lastSource = null;
let lastResult = null;

function compileWasm(url) {
    return WebAssembly.compileStreaming(fetch(url)).catch(async () => {
        /* MIME タイプが application/wasm でない環境向けの代替経路 */
        const response = await fetch(url);
        return WebAssembly.compile(await response.arrayBuffer());
    });
}

async function loadSysroot() {
    const response = await fetch(sysrootUrl);
    const files = [];
    for (const { name, content } of tarContents(await response.arrayBuffer())) {
        if (name.endsWith('/')) continue;
        files.push({ name, dir: name.split('/').slice(0, -1).join('/'), content });
    }
    for (const [name, content] of Object.entries(EXTRA_FILES)) {
        files.push({ name, dir: '', content });
    }
    return files;
}

/* コンパイル済みの WebAssembly.Module からEmscriptenモジュールを生成する。 */
function createTool(factory, wasmModule, thisProgram, log) {
    return factory({
        thisProgram,
        print: log,
        printErr: log,
        instantiateWasm(imports, onSuccess) {
            WebAssembly.instantiate(wasmModule, imports).then(instance => onSuccess(instance, wasmModule));
            return {};
        }
    });
}

function writeFiles(tool, files) {
    const createdDirs = new Set();
    for (const { name, dir, content } of files) {
        if (dir && !createdDirs.has(dir)) {
            tool.FS.mkdirTree(dir);
            createdDirs.add(dir);
        }
        tool.FS.writeFile(name, content);
    }
}

/* Clang ドライバに -### を渡し、cc1 と wasm-ld の引数を取得する。フラグは固定のため一度だけ実行する。 */
async function getInvocation(clangModule) {
    let output = '';
    const driver = await createTool(Clang, clangModule, 'clang++', line => { output += line + '\n'; });
    driver.FS.writeFile(FILE_NAME, '');
    driver.FS.mkdirTree('/lib/wasm32-wasi');
    driver.FS.mkdirTree('/include/c++/v1');
    driver.FS.writeFile('/lib/wasm32-wasi/crt1-command.o', new Uint8Array(0));
    driver.FS.writeFile('/lib/wasm32-wasi/crt1-reactor.o', new Uint8Array(0));
    if (driver.callMain([FILE_NAME, ...FLAGS, '-###']) !== 0) {
        throw new Error(`Clangドライバの起動に失敗しました。\n${output}`);
    }
    const lines = output.split('\n');
    const parse = key => {
        const line = lines.find(l => l.includes(key));
        if (!line) throw new Error(`Clangドライバの出力に ${key} がありません。\n${output}`);
        const args = line.match(/"([^"]*)"/g).map(s => s.slice(1, -1)).slice(1);
        return { args, artifact: args[args.indexOf('-o') + 1] };
    };
    return { compiler: parse('-cc1'), linker: parse('wasm-ld') };
}

async function loadToolchain() {
    const [clangModule, lldModule, sysroot] = await Promise.all([
        compileWasm(clangWasmUrl),
        compileWasm(lldWasmUrl),
        loadSysroot()
    ]);
    const invocation = await getInvocation(clangModule);
    return { clangModule, lldModule, sysroot, invocation };
}

function getToolchain() {
    toolchainPromise ??= loadToolchain().catch(err => {
        /* 読み込みに失敗した場合は次回に再試行する */
        toolchainPromise = null;
        throw err;
    });
    return toolchainPromise;
}

async function compile(source) {
    const { clangModule, lldModule, sysroot, invocation } = await getToolchain();
    let log = '';
    const append = line => { log += line + '\n'; };

    /* Emscripten の callMain は1インスタンスにつき1回のため、インスタンスは毎回生成する。
       また callMain は引数の配列を書き換えるため、キャッシュした配列はコピーして渡す。 */
    const [clang, lld] = await Promise.all([
        createTool(Clang, clangModule, 'clang++', append),
        createTool(LLD, lldModule, 'wasm-ld', append)
    ]);

    writeFiles(clang, sysroot);
    clang.FS.writeFile(FILE_NAME, source + '\n' + HARNESS);
    if (clang.callMain([...invocation.compiler.args]) !== 0) return { log, module: null };

    writeFiles(lld, sysroot);
    lld.FS.writeFile(invocation.compiler.artifact, clang.FS.readFile(invocation.compiler.artifact));
    if (lld.callMain([...invocation.linker.args]) !== 0) return { log, module: null };

    const module = await WebAssembly.compile(lld.FS.readFile(invocation.linker.artifact));
    return { log, module };
}

self.onmessage = async ({ data }) => {
    const { jobId, source } = data;
    try {
        if (source !== lastSource) {
            lastResult = await compile(source);
            lastSource = lastResult.module ? source : null;
        }
        const { log, module } = lastResult;
        if (!module) {
            self.postMessage({ jobId, type: 'compile-error', output: log || 'コンパイルに失敗しました。' });
            return;
        }
        self.postMessage({ jobId, type: 'compiled', module, compileOutput: log });
    } catch (err) {
        self.postMessage({ jobId, type: 'error', output: String(err?.stack || err) });
    }
};

/* ページを開いた時点でコンパイラ一式の読み込みを開始する */
getToolchain().catch(() => {});
