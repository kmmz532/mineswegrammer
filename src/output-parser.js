export const SIZE = 10;
export const CELLS = SIZE * SIZE;

const MOVE_LINE = /^\s*(\d+)回目:\(\s*(-?\d+),\s*(-?\d+)\)(---BOMB!)?$/;
const GAME_LINE = /^\s*\d+回目：\s*\d+$/;
const SUCCESS_LINE = /^成功回数：(\d+)$/;
const AVERAGE_LINE = /^平均開示数：\s*([\d.]+)$/;
const BOARD_CELL = /^(B|-|\d)$/;

/*
 * 本体（minemain）と同じ形式の出力から、盤面と集計を読み取る。
 * cells は printpanel と同じ表記（B = 地雷、- = 未開封、数字 = 開封済み）で、盤面がなければ null。
 * success は複数回実行したときだけ数値になる。
 */
export function parseOutput(output) {
    const result = { turns: 0, opened: 0, bomb: false, last: null, cells: null, games: 0, success: null, average: null };
    const boardCells = [];
    for (const line of output.split(/\r?\n/)) {
        const move = line.match(MOVE_LINE);
        if (move) {
            result.turns = +move[1];
            result.last = { x: +move[2], y: +move[3] };
            result.bomb = Boolean(move[4]);
            if (!result.bomb) result.opened++;
            continue;
        }
        if (GAME_LINE.test(line)) {
            result.games++;
            continue;
        }
        const success = line.match(SUCCESS_LINE);
        if (success) {
            result.success = +success[1];
            continue;
        }
        const average = line.match(AVERAGE_LINE);
        if (average) {
            result.average = average[1];
            continue;
        }
        const row = line.trim().split(/\s+/);
        if (row.length === SIZE && row.every(v => BOARD_CELL.test(v))) boardCells.push(...row);
    }
    if (boardCells.length === CELLS) result.cells = boardCells;
    return result;
}
