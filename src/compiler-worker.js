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

/* 言語ごとのドライバ名・ファイル名・フラグ。C は本体の実行環境（gcc の既定）に合わせて gnu17 とする。 */
const LANGUAGES = {
    c: { program: 'clang', fileName: 'main.c', flags: ['-std=gnu17', '-O2'] },
    cpp: { program: 'clang++', fileName: 'main.cpp', flags: ['-std=c++17', '-O2'] }
};
const EXTRA_FILES = { 'mine.h': new TextEncoder().encode(mineHeader) };

let toolchainPromise = null;
/* 言語ごとのコンパイラ引数。ドライバの起動は言語ごとに一度だけ行う。 */
const invocations = new Map();
/* 直前にコンパイルしたソース（言語を含む）と結果。同じコードの再実行ではコンパイルを省略する。 */
let lastKey = null;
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

/* Clang ドライバに -### を渡し、cc1 と wasm-ld の引数を取得する。 */
async function loadInvocation(clangModule, { program, fileName, flags }) {
    let output = '';
    const driver = await createTool(Clang, clangModule, program, line => { output += line + '\n'; });
    driver.FS.writeFile(fileName, '');
    driver.FS.mkdirTree('/lib/wasm32-wasi');
    driver.FS.mkdirTree('/include/c++/v1');
    driver.FS.writeFile('/lib/wasm32-wasi/crt1-command.o', new Uint8Array(0));
    driver.FS.writeFile('/lib/wasm32-wasi/crt1-reactor.o', new Uint8Array(0));
    if (driver.callMain([fileName, ...flags, '-###']) !== 0) {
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
    return { clangModule, lldModule, sysroot };
}

function getToolchain() {
    toolchainPromise ??= loadToolchain().catch(err => {
        /* 読み込みに失敗した場合は次回に再試行する */
        toolchainPromise = null;
        throw err;
    });
    return toolchainPromise;
}

function getInvocation(clangModule, language) {
    if (!invocations.has(language)) {
        invocations.set(language, loadInvocation(clangModule, LANGUAGES[language]).catch(err => {
            invocations.delete(language);
            throw err;
        }));
    }
    return invocations.get(language);
}

async function compile(source, language) {
    const { clangModule, lldModule, sysroot } = await getToolchain();
    const invocation = await getInvocation(clangModule, language);
    const { program, fileName } = LANGUAGES[language];
    let log = '';
    const append = line => { log += line + '\n'; };

    /* Emscripten の callMain は1インスタンスにつき1回のため、インスタンスは毎回生成する。
       また callMain は引数の配列を書き換えるため、キャッシュした配列はコピーして渡す。 */
    const [clang, lld] = await Promise.all([
        createTool(Clang, clangModule, program, append),
        createTool(LLD, lldModule, 'wasm-ld', append)
    ]);

    writeFiles(clang, sysroot);
    clang.FS.writeFile(fileName,source + '\n' + HARNESS);
    if (clang.callMain([...invocation.compiler.args]) !== 0) return { log, module: null };

    writeFiles(lld, sysroot);
    lld.FS.writeFile(invocation.compiler.artifact, clang.FS.readFile(invocation.compiler.artifact));
    if (lld.callMain([...invocation.linker.args]) !== 0) return { log, module: null };

    const module = await WebAssembly.compile(lld.FS.readFile(invocation.linker.artifact));
    return { log, module };
}

self.onmessage = async ({ data }) => {
    const { jobId, source } = data;
    const language = LANGUAGES[data.language] ? data.language : 'c';
    const key = `${language}\n${source}`;
    try {
        if (key !== lastKey) {
            lastResult = await compile(source, language);
            lastKey = lastResult.module ? key : null;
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

/* ページを開いた時点でコンパイラ一式の読み込みと、既定の言語（C）の引数取得を開始する */
getToolchain().then(({ clangModule }) => getInvocation(clangModule, 'c')).catch(() => {});
