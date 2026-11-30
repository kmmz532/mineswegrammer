export const SIZE = 10;
export const CELLS = SIZE * SIZE;
/* 地雷数（mine.h の NUMB）。全マスを開ききったゲームを成功とみなす判定に使う。 */
export const NUMB = 5;

const MOVE_LINE = /^\s*(\d+)回目:\(\s*(-?\d+),\s*(-?\d+)\)(---BOMB!)?$/;
const GAME_LINE = /^\s*(\d+)回目：\s*(\d+)$/;
const SUCCESS_LINE = /^成功回数：(\d+)$/;
const AVERAGE_LINE = /^平均開示数：\s*([\d.]+)$/;
const BOARD_CELL = /^(B|-|\d)$/;

/*
 * 本体（minemain）の出力1行を判定する。
 *   move:    1回実行時の1手（turn, x, y, bomb）
 *   game:    複数回実行時の1ゲームの結果（game, opened）
 *   success / average: 複数回実行時の集計
 *   board:   printpanel の1行（cells）
 * いずれにも当たらない行（panelopen() 内の printf など）は null を返す。
 */
export function parseLine(line) {
    const move = line.match(MOVE_LINE);
    if (move) return { type: 'move', turn: +move[1], x: +move[2], y: +move[3], bomb: Boolean(move[4]) };
    const game = line.match(GAME_LINE);
    if (game) return { type: 'game', game: +game[1], opened: +game[2] };
    const success = line.match(SUCCESS_LINE);
    if (success) return { type: 'success', value: +success[1] };
    const average = line.match(AVERAGE_LINE);
    if (average) return { type: 'average', value: average[1] };
    const row = line.trim().split(/\s+/);
    if (row.length === SIZE && row.every(v => BOARD_CELL.test(v))) return { type: 'board', cells: row };
    return null;
}

/*
 * 本体（minemain）と同じ形式の出力から、盤面と集計を読み取る。
 * moves は開いた順の座標の一覧（1回実行のときのみ）。
 * cells は printpanel と同じ表記（B = 地雷、- = 未開封、数字 = 開封済み）で、盤面がなければ null。
 * success は複数回実行したときだけ数値になる。
 */
export function parseOutput(output) {
    const result = { moves: [], turns: 0, opened: 0, bomb: false, last: null, cells: null, games: 0, success: null, average: null };
    const boardCells = [];
    for (const line of output.split(/\r?\n/)) {
        const parsed = parseLine(line);
        if (!parsed) continue;
        if (parsed.type === 'move') {
            result.turns = parsed.turn;
            result.last = { x: parsed.x, y: parsed.y };
            result.bomb = parsed.bomb;
            result.moves.push({ ...result.last, bomb: parsed.bomb });
            if (!parsed.bomb) result.opened++;
            continue;
        }
        if (parsed.type === 'game') {
            result.games++;
            continue;
        }
        if (parsed.type === 'success') {
            result.success = parsed.value;
            continue;
        }
        if (parsed.type === 'average') {
            result.average = parsed.value;
            continue;
        }
        boardCells.push(...parsed.cells);
    }
    if (boardCells.length === CELLS) result.cells = boardCells;
    return result;
}
