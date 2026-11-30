import './style.css';
import sampleSource from './sample.c?raw';

const SIZE = 10;
const CELLS = SIZE * SIZE;
const NOP = 11;
const TIMEOUT_MS = 30000;
const STORAGE_KEY = 'mineswegrammer:source';
const STATE_LABELS = { 1: 'エラー', 2: '爆弾', 3: 'クリア' };

const $ = id => document.getElementById(id);
let worker;
let job = 0;
let executionTimer = null;

function createWorker() {
    worker = new Worker(new URL('./runner-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = receive;
    worker.onerror = event => {
        event.preventDefault();
        finish('実行エラー', `Workerでエラーが発生しました: ${event.message || '不明なエラー'}`);
        restartWorker();
    };
}

function restartWorker() {
    worker.terminate();
    createWorker();
}

function finish(state, log) {
    clearTimeout(executionTimer);
    executionTimer = null;
    $('run').disabled = false;
    $('state').textContent = state;
    $('log').textContent = log;
}

function draw(values, last, bomb) {
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < SIZE; i++) {
        for (let j = 0; j < SIZE; j++) {
            const v = values[i * SIZE + j];
            const isLast = last && last.x === i && last.y === j;
            const cell = document.createElement('div');
            cell.className = 'cell' + (v !== NOP ? ' open' : '') + (isLast ? ' current' : '') + (v > 0 && v < 4 ? ' n' + v : '');
            if (bomb && isLast) {
                cell.textContent = '✹';
                cell.classList.add('bomb');
            } else {
                cell.textContent = v === NOP ? '·' : String(v);
            }
            fragment.append(cell);
        }
    }
    $('board').replaceChildren(fragment);
}

function parseOutput(output) {
    const result = { moves: [], logLines: [], summary: null, values: Array(CELLS).fill(NOP), bomb: false, last: null };
    for (const line of output.trim().split(/\r?\n/)) {
        const move = line.match(/^MOVE (\d+) (\d+) (\d+) (\S+)/);
        if (move) {
            result.moves.push(line);
            result.logLines.push(line);
            result.last = { x: +move[2], y: +move[3] };
            if (move[4] === 'BOMB') result.bomb = true;
            continue;
        }
        const summary = line.match(/^SUMMARY (\d+) (\d+) (-?\d+) (-?\d+)/);
        if (summary) {
            result.summary = { ended: +summary[1], opened: +summary[2] };
            continue;
        }
        const board = line.match(/^BOARD((?:\s+-?\d+)+)$/);
        if (board) {
            const values = board[1].trim().split(/\s+/).map(Number);
            if (values.length === CELLS) result.values = values;
            continue;
        }
        /* ERROR 行と、panelopen() 内の printf などのユーザー出力をログに残す。 */
        if (line) result.logLines.push(line);
    }
    return result;
}

function run() {
    const id = ++job;
    $('run').disabled = true;
    clearTimeout(executionTimer);
    executionTimer = setTimeout(() => {
        restartWorker();
        finish('タイムアウト', `実行が${TIMEOUT_MS / 1000}秒を超えたため停止しました。while(1) などの無限ループを確認してください。`);
    }, TIMEOUT_MS);
    $('state').textContent = 'コンパイル中';
    $('log').textContent = 'Clangを起動しています。初回は時間がかかる場合があります。';
    worker.postMessage({ jobId: id, source: $('source').value });
}

function receive({ data }) {
    if (data.jobId !== job) return;
    if (data.type === 'compile-error') return finish('コンパイルエラー', data.output);
    if (data.type === 'error') return finish('実行エラー', data.output);

    const { moves, logLines, summary, values, bomb, last } = parseOutput(data.output);
    draw(values, last, bomb);
    $('turn').textContent = moves.length;
    $('opened').textContent = summary ? summary.opened : 0;
    const state = summary ? (STATE_LABELS[summary.ended] || '終了') : (data.errors ? '実行エラー' : '終了');
    finish(state, [logLines.join('\n'), data.errors, data.compileOutput].filter(Boolean).join('\n'));
}

function loadSource() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        $('source').value = saved || sampleSource;
    } catch {
        $('source').value = sampleSource;
    }
}

function saveSource() {
    try {
        localStorage.setItem(STORAGE_KEY, $('source').value);
    } catch { /* 保存できなくても動作は継続する */ }
}

createWorker();
loadSource();
draw(Array(CELLS).fill(NOP), null, false);

$('run').addEventListener('click', run);
$('source').addEventListener('input', saveSource);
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
