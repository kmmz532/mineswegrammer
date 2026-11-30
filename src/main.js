import './style.css';
import sampleSource from './sample.c?raw';
import { parseOutput, CELLS, SIZE } from './output-parser.js';

const TIMEOUT_MS = 120000;
const MAX_GAMES = 10000;
const SOURCE_KEY = 'mineswegrammer:source';
const LANGUAGE_KEY = 'mineswegrammer:language';

const $ = id => document.getElementById(id);
let compiler;
let runner;
let job = 0;
let executionTimer = null;
let compileOutput = '';

/* localStorage が使えない環境（プライベートモード等）でも動作を継続する */
function readStorage(key) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function writeStorage(key, value) {
    try {
        if (value === null) {
            localStorage.removeItem(key);
            return;
        }
        localStorage.setItem(key, value);
    } catch { /* 保存できなくても動作は継続する */ }
}

/*
 * Workerにメッセージとエラーの処理を設定する。
 * Vite は new Worker(new URL(...)) の形でしかWorkerをバンドルしないため、生成は呼び出し側で行う。
 */
function setUpWorker(worker, onMessage, errorState, onError) {
    worker.onmessage = onMessage;
    worker.onerror = event => {
        event.preventDefault();
        finish(errorState, `Workerでエラーが発生しました: ${event.message || '不明なエラー'}`);
        onError();
    };
    return worker;
}

function createCompiler() {
    const worker = new Worker(new URL('./compiler-worker.js', import.meta.url), { type: 'module' });
    compiler = setUpWorker(worker, receiveCompiled, 'コンパイルエラー', () => {
        compiler.terminate();
        createCompiler();
    });
}

function createRunner() {
    const worker = new Worker(new URL('./runner-worker.js', import.meta.url), { type: 'module' });
    runner = setUpWorker(worker, receiveResult, '実行エラー', restartRunner);
}

/* 実行用Workerだけを作り直す。読み込み済みのコンパイラは維持される。 */
function restartRunner() {
    runner.terminate();
    createRunner();
}

function finish(state, log) {
    clearTimeout(executionTimer);
    executionTimer = null;
    $('run').disabled = false;
    $('state').textContent = state;
    $('log').textContent = log;
}

/* cells は本体の printpanel と同じ表記（B = 地雷、- = 未開封、数字 = 開封済み）。 */
function draw(cells, last) {
    const fragment = document.createDocumentFragment();
    cells.forEach((v, index) => {
        const isLast = last && last.x === Math.floor(index / SIZE) && last.y === index % SIZE;
        const cell = document.createElement('div');
        cell.className = 'cell' + (v !== '-' ? ' open' : '') + (isLast ? ' current' : '') + (/^[1-3]$/.test(v) ? ' n' + v : '');
        if (v === 'B') {
            cell.textContent = '✹';
            cell.classList.add('bomb');
        } else {
            cell.textContent = v === '-' ? '·' : v;
        }
        fragment.append(cell);
    });
    $('board').replaceChildren(fragment);
}

function readGames() {
    const games = Math.trunc(Number($('games').value));
    if (!Number.isFinite(games) || games < 1) return 1;
    return Math.min(games, MAX_GAMES);
}

function run() {
    const id = ++job;
    $('run').disabled = true;
    clearTimeout(executionTimer);
    $('state').textContent = 'コンパイル中';
    $('log').textContent = 'Clangを起動しています。初回は時間がかかる場合があります。';
    compiler.postMessage({ jobId: id, source: $('source').value, language: $('language').value });
}

function receiveCompiled({ data }) {
    if (data.jobId !== job) return;
    if (data.type === 'compile-error') return finish('コンパイルエラー', data.output);
    if (data.type === 'error') return finish('実行エラー', data.output);

    compileOutput = data.compileOutput;
    $('state').textContent = '実行中';
    executionTimer = setTimeout(() => {
        restartRunner();
        finish('タイムアウト', `実行が${TIMEOUT_MS / 1000}秒を超えたため停止しました。無限ループや、範囲外、開封済みの座標を返し続けていないかを確認してください。`);
    }, TIMEOUT_MS);
    runner.postMessage({ jobId: data.jobId, module: data.module, games: readGames() });
}

function receiveResult({ data }) {
    if (data.jobId !== job) return;
    if (data.type === 'error') return finish('実行エラー', data.output);

    const result = parseOutput(data.output);
    const log = [data.output.trimEnd(), data.errors, compileOutput].filter(Boolean).join('\n');
    draw(result.cells || Array(CELLS).fill('-'), result.last);

    if (result.success !== null) {
        $('turn').textContent = result.games;
        $('opened').textContent = result.average ?? '-';
        return finish(`成功 ${result.success}/${result.games}`, log);
    }
    $('turn').textContent = result.turns;
    $('opened').textContent = result.opened;
    const state = data.errors ? '実行エラー' : result.bomb ? '爆弾' : result.cells ? 'クリア' : '終了';
    finish(state, log);
}

/* 初期コードのままなら保存しない。リポジトリで sample.c を更新したとき、未編集の利用者には新しい内容を表示するため。 */
function saveSource() {
    const source = $('source').value;
    writeStorage(SOURCE_KEY, source === sampleSource ? null : source);
}

createCompiler();
createRunner();
$('source').value = readStorage(SOURCE_KEY) || sampleSource;
/* 保存値が選択肢にない場合、select の値は空になるため既定の C に戻す */
$('language').value = readStorage(LANGUAGE_KEY) || 'c';
if (!$('language').value) $('language').value = 'c';
draw(Array(CELLS).fill('-'), null);

$('run').addEventListener('click', run);
$('source').addEventListener('input', saveSource);
$('language').addEventListener('change', () => writeStorage(LANGUAGE_KEY, $('language').value));
$('source').addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        if (!$('run').disabled) run();
        return;
    }
    if (event.key === 'Tab' && !event.shiftKey) {
        event.preventDefault();
        $('source').setRangeText('    ', $('source').selectionStart, $('source').selectionEnd, 'end');
        saveSource();
    }
});
