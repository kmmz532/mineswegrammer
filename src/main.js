import './style.css';
import sampleSource from './sample.c?raw';

const SIZE = 10;
const CELLS = SIZE * SIZE;
const TIMEOUT_MS = 120000;
const STORAGE_KEY = 'mineswegrammer:source';
const LANGUAGE_KEY = 'mineswegrammer:language';
const MAX_GAMES = 10000;

const $ = id => document.getElementById(id);
let compiler;
let runner;
let job = 0;
let executionTimer = null;
let compileOutput = '';

function createCompiler() {
    compiler = new Worker(new URL('./compiler-worker.js', import.meta.url), { type: 'module' });
    compiler.onmessage = receiveCompiled;
    compiler.onerror = event => {
        event.preventDefault();
        finish('コンパイルエラー', `コンパイラのWorkerでエラーが発生しました: ${event.message || '不明なエラー'}`);
        compiler.terminate();
        createCompiler();
    };
}

function createRunner() {
    runner = new Worker(new URL('./runner-worker.js', import.meta.url), { type: 'module' });
    runner.onmessage = receiveResult;
    runner.onerror = event => {
        event.preventDefault();
        finish('実行エラー', `実行用のWorkerでエラーが発生しました: ${event.message || '不明なエラー'}`);
        restartRunner();
    };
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
    for (let i = 0; i < SIZE; i++) {
        for (let j = 0; j < SIZE; j++) {
            const v = cells[i * SIZE + j];
            const isLast = last && last.x === i && last.y === j;
            const cell = document.createElement('div');
            cell.className = 'cell' + (v !== '-' ? ' open' : '') + (isLast ? ' current' : '') + (/^[1-3]$/.test(v) ? ' n' + v : '');
            if (v === 'B') {
                cell.textContent = '✹';
                cell.classList.add('bomb');
            } else {
                cell.textContent = v === '-' ? '·' : v;
            }
            fragment.append(cell);
        }
    }
    $('board').replaceChildren(fragment);
}

/* 本体（minemain）と同じ形式の出力から、盤面と集計を読み取る。 */
function parseOutput(output) {
    const result = { turns: 0, opened: 0, bomb: false, last: null, cells: null, games: 0, success: null, average: null };
    const boardRows = [];
    for (const line of output.split(/\r?\n/)) {
        const move = line.match(/^\s*(\d+)回目:\(\s*(-?\d+),\s*(-?\d+)\)(---BOMB!)?$/);
        if (move) {
            result.turns = +move[1];
            result.last = { x: +move[2], y: +move[3] };
            if (move[4]) result.bomb = true;
            if (!move[4]) result.opened++;
            continue;
        }
        if (/^\s*\d+回目：\s*\d+$/.test(line)) {
            result.games++;
            continue;
        }
        const success = line.match(/^成功回数：(\d+)$/);
        if (success) {
            result.success = +success[1];
            continue;
        }
        const average = line.match(/^平均開示数：\s*([\d.]+)$/);
        if (average) {
            result.average = average[1];
            continue;
        }
        const row = line.trim().split(/\s+/);
        if (row.length === SIZE && row.every(v => /^(B|-|\d)$/.test(v))) boardRows.push(...row);
    }
    if (boardRows.length === CELLS) result.cells = boardRows;
    return result;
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

function readGames() {
    const games = Math.trunc(Number($('games').value));
    if (!Number.isFinite(games) || games < 1) return 1;
    return Math.min(games, MAX_GAMES);
}

function receiveResult({ data }) {
    if (data.jobId !== job) return;
    if (data.type === 'error') return finish('実行エラー', data.output);

    const result = parseOutput(data.output);
    const log = [data.output.replace(/\s+$/, ''), data.errors, compileOutput].filter(Boolean).join('\n');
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

function loadSource() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        $('source').value = saved || sampleSource;
    } catch {
        $('source').value = sampleSource;
    }
}

/* 初期コードのままなら保存しない。リポジトリで sample.c を更新したとき、未編集の利用者には新しい内容を表示するため。 */
function saveSource() {
    try {
        const source = $('source').value;
        if (source === sampleSource) {
            localStorage.removeItem(STORAGE_KEY);
            return;
        }
        localStorage.setItem(STORAGE_KEY, source);
    } catch { /* 保存できなくても動作は継続する */ }
}

function loadLanguage() {
    try {
        const saved = localStorage.getItem(LANGUAGE_KEY);
        if (saved) $('language').value = saved;
    } catch { /* 保存できない環境では既定の C を使う */ }
}

function saveLanguage() {
    try {
        localStorage.setItem(LANGUAGE_KEY, $('language').value);
    } catch { /* 保存できなくても動作は継続する */ }
}

createCompiler();
createRunner();
loadSource();
loadLanguage();
draw(Array(CELLS).fill('-'), null);

$('run').addEventListener('click', run);
$('source').addEventListener('input', saveSource);
$('language').addEventListener('change', saveLanguage);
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
