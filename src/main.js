import './style.css';

const $ = id => document.getElementById(id);
let worker;
let job = 0;
let executionTimer = null;

function createWorker() {
    worker = new Worker(new URL('./runner-worker.js', import.meta.url), {
        type: 'module'
    });
    worker.onmessage = receive;
}
createWorker();

function message(text, kind = '') {
    $('message').textContent = text;
    $('message').className = 'status ' + kind;
}

function draw(values, last, bomb) {
    const board = $('board');
    board.innerHTML = '';
    for (let i = 0; i < 10; i++)
        for (let j = 0; j < 10; j++) {
            const v = values[i * 10 + j],
                cell = document.createElement('div');
            cell.className = 'cell' + (v !== 11 ? ' open' : '') + (last && last.x === i && last.y === j ? ' current' : '') + (v > 0 && v < 4 ? ' n' + v : '');
            if (bomb && last && last.x === i && last.y === j) {
                cell.textContent = '✹';
                cell.classList.add('bomb');
            } else cell.textContent = v === 11 ? '·' : String(v);
            board.append(cell);
        }
}

function run() {
    const id = ++job;
    $('run').disabled = true;
    $('reset').disabled = true;
    clearTimeout(executionTimer);
    executionTimer = setTimeout(() => {
        worker.terminate();
        createWorker();
        $('run').disabled = false;
        $('reset').disabled = false;
        $('state').textContent = 'タイムアウト';
        $('log').textContent = '実行が10秒を超えたため停止しました。while(1) などの無限ループを確認してください。';
        message('実行時間制限により停止しました。', 'bad');
    }, 10000);
    $('state').textContent = 'コンパイル中';
    $('log').textContent = 'Clangを起動しています。初回は時間がかかる場合があります。';
    message('C言語をコンパイルしています…');
    worker.postMessage({
        jobId: id,
        source: $('source').value
    });
}

function receive({
    data
}) {
    clearTimeout(executionTimer);
    if (data.jobId !== job) return;
    $('run').disabled = false;
    $('reset').disabled = false;
    if (data.type === 'compile-error') {
        $('state').textContent = 'コンパイルエラー';
        $('log').textContent = data.output;
        message('コンパイルエラー', 'bad');
        return;
    }
    if (data.type === 'error') {
        $('state').textContent = '実行エラー';
        $('log').textContent = data.output;
        message('実行エラー', 'bad');
        return;
    }
    const lines = data.output.trim().split(/\r?\n/);
    let moves = [],
        summary = null,
        values = Array(100).fill(11),
        bomb = false,
        last = null;
    for (const line of lines) {
        let m = line.match(/^MOVE (\d+) (\d+) (\d+) (\S+)/);
        if (m) {
            moves.push(line);
            last = {
                x: +m[2],
                y: +m[3]
            };
            if (m[4] === 'BOMB') bomb = true;
            continue;
        }
        m = line.match(/^SUMMARY (\d+) (\d+) (-?\d+) (-?\d+)/);
        if (m) summary = m;
        m = line.match(/^BOARD((?:\s+-?\d+){100})$/);
        if (m) values = m[1].trim().split(/\s+/).map(Number);
        if (line.startsWith('ERROR')) moves.push(line);
    }
    draw(values, last, bomb);
    const opened = summary ? +summary[2] : 0,
        turns = moves.filter(x => x.startsWith('MOVE')).length;
    $('turn').textContent = turns;
    $('opened').textContent = opened;
    const state = summary ? ({
        1: 'エラー',
        2: '爆弾',
        3: 'クリア'
    } [+summary[1]] || '終了') : '終了';
    $('state').textContent = state;
    $('log').textContent = moves.join('\n') + (data.errors ? '\n' + data.errors : '') + (data.compileOutput ? '\n' + data.compileOutput : '');
    message(state === 'クリア' ? 'クリア！' : state === '爆弾' ? '爆弾に当たりました。' : state === 'エラー' ? '実行中にエラーが発生しました。' : '実行が終了しました。', state === 'クリア' ? 'good' : 'bad');
}
$('run').onclick = run;
$('reset').onclick = run;
