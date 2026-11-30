import './style.css';
import sampleSource from './sample.c?raw';
import { parseOutput, parseLine, CELLS, SIZE, NUMB } from './output-parser.js';

const TIMEOUT_MS = 120000;
const MAX_GAMES = 10000;
const SOURCE_KEY = 'mineswegrammer:source';
const LANGUAGE_KEY = 'mineswegrammer:language';
const SPEED_KEY = 'mineswegrammer:speed';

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

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function showLog(text) {
    $('log').textContent = text;
    $('log').scrollTop = $('log').scrollHeight;
}

/*
 * 出力を1行ずつ表示し、1手（複数回実行では1ゲーム）ごとに delay ミリ秒待つ。
 * 再生中に再度実行された場合は中断して false を返す。
 */
async function replay(id, output, finalCells, delay) {
    const shown = [];
    const cells = Array(CELLS).fill('-');
    let opened = 0, games = 0, success = 0, total = 0;
    draw(cells, null);
    $('turn').textContent = 0;
    $('opened').textContent = 0;
    for (const line of output.trimEnd().split(/\r?\n/)) {
        if (id !== job) return false;
        shown.push(line);
        const parsed = parseLine(line);
        if (parsed?.type !== 'move' && parsed?.type !== 'game') continue;

        if (parsed.type === 'move') {
            const index = parsed.x * SIZE + parsed.y;
            cells[index] = parsed.bomb ? 'B' : finalCells?.[index] ?? '-';
            if (!parsed.bomb) opened++;
            draw(cells, parsed);
            $('turn').textContent = parsed.turn;
            $('opened').textContent = opened;
        }
        if (parsed.type === 'game') {
            games++;
            if (parsed.opened === CELLS - NUMB) success++;
            total += parsed.opened;
            $('turn').textContent = games;
            $('opened').textContent = (total / games).toFixed(2);
            $('state').textContent = `再生中 成功 ${success}/${games}`;
        }
        showLog(shown.join('\n'));
        await sleep(delay);
    }
    return id === job;
}

async function receiveResult({ data }) {
    if (data.jobId !== job) return;
    if (data.type === 'error') return finish('実行エラー', data.output);

    const result = parseOutput(data.output);
    const log = [data.output.trimEnd(), data.errors, compileOutput].filter(Boolean).join('\n');
    const delay = Number($('speed').value);
    if (delay > 0) {
        /* 再生中も実行ボタンは押せるようにし、押されたら再生を打ち切る */
        finish('再生中', '');
        if (!await replay(data.jobId, data.output, result.cells, delay)) return;
    }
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
$('speed').value = readStorage(SPEED_KEY) || '0';
if (!$('speed').value) $('speed').value = '0';
draw(Array(CELLS).fill('-'), null);

$('run').addEventListener('click', run);
$('source').addEventListener('input', saveSource);
$('language').addEventListener('change', () => writeStorage(LANGUAGE_KEY, $('language').value));
$('speed').addEventListener('change', () => writeStorage(SPEED_KEY, $('speed').value));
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
