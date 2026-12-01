import './style.css';
import sampleC from '../sample/sample.c?raw';
import sampleGo from '../sample/sample.go?raw';
import { parseOutput, parseLine, DEFAULT_CONFIG } from './output-parser.js';
import { EditorView, basicSetup } from 'codemirror';
import { keymap } from '@codemirror/view';
import { Compartment } from '@codemirror/state';
import { indentWithTab } from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import { cpp } from '@codemirror/lang-cpp';
import { go } from '@codemirror/lang-go';
import goRunnerUrl from './generated/go-runner.wasm?url';

const TIMEOUT_MS = 5 * 60 * 1000; // 5分間
const MAX_GAMES = 99999999;
/* C と C++ は同じコードを共有し、Go は別に保存する */
const SOURCE_KEYS = { c: 'mineswegrammer:source', go: 'mineswegrammer:source:go' };
/* go/main.go がコードの読み込みエラー時に返す終了コード */
const GO_LOAD_ERROR_CODE = 2;
const LANGUAGE_KEY = 'mineswegrammer:language';
const SPEED_KEY = 'mineswegrammer:speed';
const GAME_WIDTH_KEY = 'mineswegrammer:game-width';
const CONFIG_KEY = 'mineswegrammer:config';
/* 盤面の縦横の範囲。compiler-worker.js の LIMITS と合わせる */
const MIN_SIZE = 2;
const MAX_SIZE = 30;
/* 区切り線で変えられる盤面側の幅の下限。コード側も同じ幅を下回らないようにする */
const MIN_PANE_WIDTH = 320;
const TIMEOUT_MESSAGE = `実行が${TIMEOUT_MS / 1000}秒を超えたため停止しました。無限ループや、範囲外、開封済みの座標を返し続けていないかを確認してください。`;

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/* localStorage が使えない環境（プライベートモード等）でも動作を継続する */
function readStorage(key) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

/* value が null の場合は保存値を削除する */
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
 * select の値を保存値で復元し、変更時に保存する。
 * 保存値が選択肢にない場合、select の値は空になるため fallback に戻す。
 */
function bindSelect(select, key, fallback) {
    select.value = readStorage(key) || fallback;
    if (!select.value) select.value = fallback;
    select.addEventListener('change', () => writeStorage(key, select.value));
}

const clamp = (value, min, max, fallback) => {
    const n = Math.trunc(Number(value));
    return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
};

/* 画面の入力欄から盤面の設定（縦・横・爆弾数）を読み取る。爆弾数は全マス数未満に制限する */
function readConfig() {
    const tate = clamp($('tate').value, MIN_SIZE, MAX_SIZE, DEFAULT_CONFIG.tate);
    const yoko = clamp($('yoko').value, MIN_SIZE, MAX_SIZE, DEFAULT_CONFIG.yoko);
    const numb = clamp($('numb').value, 1, tate * yoko - 1, DEFAULT_CONFIG.numb);
    return { tate, yoko, numb };
}

/* 入力欄を保存値で復元し、変更時に値を補正して保存する。設定が変わったら空の盤面を描き直す */
function bindConfig() {
    let saved = {};
    try {
        saved = JSON.parse(readStorage(CONFIG_KEY)) || {};
    } catch { /* 保存値が壊れていれば既定値を使う */ }
    for (const key of ['tate', 'yoko', 'numb']) $(key).value = saved[key] ?? DEFAULT_CONFIG[key];
    const apply = () => {
        const config = readConfig();
        for (const key of ['tate', 'yoko', 'numb']) $(key).value = config[key];
        $('numb').max = config.tate * config.yoko - 1;
        writeStorage(CONFIG_KEY, JSON.stringify(config));
        if (!running) {
            boardConfig = config;
            drawBoard(emptyCells());
        }
    };
    for (const key of ['tate', 'yoko', 'numb']) $(key).addEventListener('change', apply);
    apply();
}

/* 盤面に表示している設定。実行中は、そのコンパイルに使った設定を保持する */
let boardConfig = DEFAULT_CONFIG;
const emptyCells = () => Array(boardConfig.tate * boardConfig.yoko).fill('-');

/* cells は本体の printpanel と同じ表記（B = 地雷、- = 未開封、数字 = 開封済み）。last は直前に開いたマス。 */
function drawBoard(cells, last = null) {
    const { yoko } = boardConfig;
    $('board').style.setProperty('--yoko', yoko);
    const fragment = document.createDocumentFragment();
    cells.forEach((v, index) => {
        const isLast = last && last.x === Math.floor(index / yoko) && last.y === index % yoko;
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

/* 盤面上部の「ターン」「開いたマス」「状態」を更新する。省略した項目は変更しない。 */
function showStats({ turn, opened, state }) {
    if (turn !== undefined) $('turn').textContent = turn;
    if (opened !== undefined) $('opened').textContent = opened;
    if (state !== undefined) $('state').textContent = state;
}

function showLog(text) {
    $('log').textContent = text;
    $('log').scrollTop = $('log').scrollHeight;
}

let compiler;
let runner;
/* 実行のたびに増やす番号。古い実行の結果や再生は、この番号と一致しなければ破棄する。 */
let job = 0;
let executionTimer = null;
let compileOutput = '';
/* 実行中（コンパイル後）かどうか。実行中は実行ボタンが「停止」になる */
let running = false;
/* 所要時間の計測用 */
let compileStartedAt = 0;
let runStartedAt = 0;
let compileSeconds = 0;
/* Go のランナー（Yaegi）。Go を選択したときに初めて取得する */
let goRunnerPromise = null;

const isGo = () => $('language').value === 'go';
const sourceKey = () => (isGo() ? SOURCE_KEYS.go : SOURCE_KEYS.c);
const sampleSource = () => (isGo() ? sampleGo : sampleC);

function loadGoRunner() {
    goRunnerPromise ??= WebAssembly.compileStreaming(fetch(goRunnerUrl))
        .catch(async () => {
            /* MIME タイプが application/wasm でない環境向けの代替経路 */
            const response = await fetch(goRunnerUrl);
            return WebAssembly.compile(await response.arrayBuffer());
        })
        .catch(err => {
            /* 取得に失敗した場合は次回に再試行する */
            goRunnerPromise = null;
            throw err;
        });
    return goRunnerPromise;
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

/* 実行ボタンの表示を切り替える。実行中は「停止」として押せるようにする */
function setRunning(value) {
    running = value;
    $('run').textContent = value ? '停止' : '実行';
}

/* 実行を終え、実行ボタンを押せる状態に戻す。 */
function finish(state, log) {
    clearTimeout(executionTimer);
    executionTimer = null;
    setRunning(false);
    $('run').disabled = false;
    showStats({ state });
    showLog(log);
}

/* 実行中のプログラムを止める。実行用Workerだけを作り直すので、コンパイラは維持される */
function stop() {
    job++;
    restartRunner();
    finish('停止', '実行を停止しました。');
}

const formatSeconds = ms => `${(ms / 1000).toFixed(2)}秒`;

function readGames() {
    const games = Math.trunc(Number($('games').value));
    if (!Number.isFinite(games) || games < 1) return 1;
    return Math.min(games, MAX_GAMES);
}

function run() {
    const id = ++job;
    $('run').disabled = true;
    clearTimeout(executionTimer);
    compileStartedAt = performance.now();
    if (isGo()) return runGo(id);
    showStats({ state: 'コンパイル中' });
    showLog('Clangを起動しています。初回は時間がかかる場合があります。');
    compiler.postMessage({ jobId: id, source: getSource(), language: $('language').value, config: readConfig() });
}

/* Go はコンパイルせず、Yaegi のランナーにコードを渡して実行する */
async function runGo(id) {
    showStats({ state: '読込中' });
    showLog('Goのランナーを読み込んでいます。初回は時間がかかる場合があります。');
    let module;
    try {
        module = await loadGoRunner();
    } catch (err) {
        if (id === job) finish('実行エラー', `Goのランナーを読み込めませんでした: ${err?.message || err}`);
        return;
    }
    if (id !== job) return;
    const config = readConfig();
    startRunner(id, module, '', config, {
        stdin: getSource(),
        args: [config.tate, config.yoko, config.numb],
        loadErrorCode: GO_LOAD_ERROR_CODE
    });
}

function receiveCompiled({ data }) {
    /* ページを開いた直後のコンパイラ準備の完了通知 */
    if (data.type === 'ready') {
        if ($('state').textContent === 'コンパイラ読込中') showStats({ state: '待機中' });
        return;
    }
    if (data.jobId !== job) return;
    if (data.type === 'compile-error') return finish('コンパイルエラー', data.output);
    if (data.type === 'error') return finish('実行エラー', data.output);

    startRunner(data.jobId, data.module, data.compileOutput, data.config);
}

/* 実行用Workerに WASM を渡して実行を始める。options は runner-worker.js に渡す追加の項目 */
function startRunner(id, module, output, config, options = {}) {
    compileOutput = output;
    boardConfig = config;
    compileSeconds = performance.now() - compileStartedAt;
    runStartedAt = performance.now();
    showStats({ state: '実行中' });
    setRunning(true);
    $('run').disabled = false;
    executionTimer = setTimeout(() => {
        restartRunner();
        finish('タイムアウト', TIMEOUT_MESSAGE);
    }, TIMEOUT_MS);
    runner.postMessage({ jobId: id, module, games: readGames(), ...options });
}

/*
 * 出力を1行ずつ表示し、マスを1つ開くごと（複数回実行では1ゲームごと）に delay ミリ秒待つ。
 * finalCells は最終盤面で、開いたマスの数字はここから取る。
 * 再生中に再度実行された場合は中断して false を返す。
 */
async function replay(id, output, finalCells, delay) {
    const shown = [];
    const cells = emptyCells();
    let opened = 0, games = 0, success = 0, total = 0;
    drawBoard(cells);
    showStats({ turn: 0, opened: 0 });

    for (const line of output.trimEnd().split(/\r?\n/)) {
        if (id !== job) return false;
        shown.push(line);
        const parsed = parseLine(line, boardConfig.yoko);
        /* 待機するのは1手または1ゲームの行だけ。それ以外の行は次の待機時にまとめて表示する */
        if (parsed?.type !== 'move' && parsed?.type !== 'game') continue;

        if (parsed.type === 'move') {
            const index = parsed.x * boardConfig.yoko + parsed.y;
            cells[index] = parsed.bomb ? 'B' : finalCells?.[index] ?? '-';
            if (!parsed.bomb) opened++;
            drawBoard(cells, parsed);
            showStats({ turn: parsed.turn, opened });
        }
        if (parsed.type === 'game') {
            games++;
            total += parsed.opened;
            if (parsed.opened === boardConfig.tate * boardConfig.yoko - boardConfig.numb) success++;
            showStats({ turn: games, opened: (total / games).toFixed(2), state: `再生中 成功 ${success}/${games}` });
        }
        showLog(shown.join('\n'));
        await sleep(delay);
    }
    return id === job;
}

/* 実行結果から、盤面上部に表示する集計と状態を求める。 */
function summarize(result, errors) {
    if (result.success !== null) {
        return { turn: result.games, opened: result.average ?? '-', state: `成功 ${result.success}/${result.games}` };
    }
    const state = errors ? '実行エラー' : result.bomb ? '爆弾' : result.cells ? 'クリア' : '終了';
    return { turn: result.turns, opened: result.opened, state };
}

async function receiveResult({ data }) {
    if (data.jobId !== job) return;
    if (data.type === 'error') return finish('実行エラー', data.output);
    if (data.type === 'compile-error') return finish('コンパイルエラー', data.output);

    const timing = `コンパイル ${formatSeconds(compileSeconds)} / 実行 ${formatSeconds(performance.now() - runStartedAt)}`;
    const result = parseOutput(data.output, boardConfig);
    const delay = Number($('speed').value);
    if (delay > 0) {
        /* 再生中も実行ボタンは押せるようにし、押されたら再生を打ち切る */
        finish('再生中', '');
        if (!await replay(data.jobId, data.output, result.cells, delay)) return;
    }

    const { turn, opened, state } = summarize(result, data.errors);
    drawBoard(result.cells || emptyCells(), result.last);
    showStats({ turn, opened });
    finish(state, [data.output.trimEnd(), data.errors, compileOutput, timing].filter(Boolean).join('\n'));
}

/* 初期コードのままなら保存しない。リポジトリで sample を更新したとき、未編集の利用者には新しい内容を表示するため。 */
function saveSource() {
    const source = getSource();
    writeStorage(sourceKey(), source === sampleSource() ? null : source);
}

const loadSource = () => readStorage(sourceKey()) || sampleSource();
const highlight = () => (isGo() ? go() : cpp());
const languageExtension = new Compartment();

/* エディタの初期内容を言語で決めるため、言語の選択はエディタより先に復元する */
bindSelect($('language'), LANGUAGE_KEY, 'c');

/*
 * シンタックスハイライト付きエディタ（CodeMirror）。
 * 枠・高さ・フォントは style.css の #source に従い、エディタはその中いっぱいに広げる。
 */
const editor = new EditorView({
    parent: $('source'),
    doc: loadSource(),
    extensions: [
        keymap.of([
            { key: 'Mod-Enter', run: () => { if (!$('run').disabled && !running) run(); return true; } },
            indentWithTab
        ]),
        basicSetup,
        languageExtension.of(highlight()),
        indentUnit.of('    '),
        EditorView.updateListener.of(update => { if (update.docChanged) saveSource(); }),
        EditorView.theme({
            '&': { height: '100%', fontSize: 'inherit' },
            '.cm-scroller': { fontFamily: 'inherit', lineHeight: 'inherit' }
        })
    ]
});
/* #source の resize: vertical を有効にするため、はみ出しを隠す */
$('source').style.overflow = 'hidden';

function getSource() {
    return editor.state.doc.toString();
}

/*
 * 言語を切り替えたら、その言語のコードとハイライトに切り替える。
 * Go のランナーは、Go を選択した時点（保存値で Go が選ばれている場合は起動時）に取得する。
 */
let editingGo = isGo();
$('language').addEventListener('change', () => {
    if (isGo()) loadGoRunner().catch(() => {});
    if (isGo() === editingGo) return;
    editingGo = isGo();
    editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: loadSource() },
        effects: languageExtension.reconfigure(highlight())
    });
});
if (isGo()) loadGoRunner().catch(() => {});

createCompiler();
createRunner();
/*
 * コードと盤面の間の区切り線。ドラッグ（または左右キー）で盤面側の幅を変え、ブラウザに保存する。
 * 幅は style.css の main の --game-width に設定する。
 */
function setGameWidth(width) {
    const main = document.querySelector('main');
    /* 3列（コード・区切り線・盤面）の間の隙間2つ分も差し引く */
    const gaps = parseFloat(getComputedStyle(main).columnGap) * 2;
    const max = main.clientWidth - MIN_PANE_WIDTH - $('splitter').offsetWidth - gaps;
    const clamped = Math.round(Math.max(MIN_PANE_WIDTH, Math.min(width, max)));
    main.style.setProperty('--game-width', `${clamped}px`);
    return clamped;
}

function setUpSplitter() {
    const splitter = $('splitter');
    const main = document.querySelector('main');
    const saved = Number(readStorage(GAME_WIDTH_KEY));
    if (saved > 0) setGameWidth(saved);
    /* ウィンドウを狭めたとき、コード側が下限を下回らないように保存値の範囲で制限し直す */
    window.addEventListener('resize', () => setGameWidth(Number(readStorage(GAME_WIDTH_KEY)) || 500));

    splitter.addEventListener('pointerdown', event => {
        splitter.setPointerCapture(event.pointerId);
        splitter.classList.add('dragging');
    });
    splitter.addEventListener('pointermove', event => {
        if (!splitter.hasPointerCapture(event.pointerId)) return;
        setGameWidth(main.getBoundingClientRect().right - event.clientX);
    });
    splitter.addEventListener('pointerup', event => {
        splitter.releasePointerCapture(event.pointerId);
        splitter.classList.remove('dragging');
        writeStorage(GAME_WIDTH_KEY, String(splitter.nextElementSibling.offsetWidth));
    });
    splitter.addEventListener('keydown', event => {
        const step = { ArrowLeft: 20, ArrowRight: -20 }[event.key];
        if (!step) return;
        event.preventDefault();
        writeStorage(GAME_WIDTH_KEY, String(setGameWidth(splitter.nextElementSibling.offsetWidth + step)));
    });
}

bindSelect($('speed'), SPEED_KEY, '0');
bindConfig();

setUpSplitter();
$('run').addEventListener('click', () => (running ? stop() : run()));
showStats({ state: 'コンパイラ読込中' });
