import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseOutput, parseLine, CELLS } from '../src/output-parser.js';

const row = cells => cells.join(' ') + ' ';

test('1回実行でクリアした出力から盤面と開いたマス数を読み取る', () => {
    const output = [
        '  1回目:( 0, 0)',
        '  2回目:( 0, 1)',
        '',
        row(['0', '1', 'B', '-', '-', '-', '-', '-', '-', '-']),
        ...Array(9).fill(row(Array(10).fill('-'))),
        ''
    ].join('\n');
    const result = parseOutput(output);
    assert.equal(result.turns, 2);
    assert.equal(result.opened, 2);
    assert.equal(result.bomb, false);
    assert.deepEqual(result.last, { x: 0, y: 1 });
    assert.equal(result.cells.length, CELLS);
    assert.deepEqual(result.cells.slice(0, 3), ['0', '1', 'B']);
    assert.equal(result.success, null);
});

test('地雷を開いた行は開いたマス数に数えない', () => {
    const result = parseOutput('  1回目:( 3, 4)\n  2回目:( 9, 9)---BOMB!\n');
    assert.equal(result.turns, 2);
    assert.equal(result.opened, 1);
    assert.equal(result.bomb, true);
    assert.deepEqual(result.last, { x: 9, y: 9 });
    assert.deepEqual(result.moves, [{ x: 3, y: 4, bomb: false }, { x: 9, y: 9, bomb: true }]);
    assert.equal(result.cells, null);
});

test('複数回実行の出力から成功回数と平均開示数を読み取る', () => {
    const output = '  1回目：95\n  2回目： 0\n成功回数：1\n平均開示数： 47.50\n';
    const result = parseOutput(output);
    assert.equal(result.games, 2);
    assert.equal(result.success, 1);
    assert.equal(result.average, '47.50');
});

test('panelopen() 内の printf など、形式に合わない行は無視する', () => {
    const result = parseOutput('debug: x=1\n  1回目:( 1, 1)\nhello world\n');
    assert.equal(result.turns, 1);
    assert.equal(result.cells, null);
});

test('parseLine は1行ごとの種類を判定する', () => {
    assert.deepEqual(parseLine(' 12回目:( 3, 4)'), { type: 'move', turn: 12, x: 3, y: 4, bomb: false });
    assert.deepEqual(parseLine('  3回目:( 9, 0)---BOMB!'), { type: 'move', turn: 3, x: 9, y: 0, bomb: true });
    assert.deepEqual(parseLine('  7回目：95'), { type: 'game', game: 7, opened: 95 });
    assert.equal(parseLine('debug'), null);
});

test('盤面の大きさを指定すると、その列数と行数で盤面を読み取る', () => {
    const output = ['  1回目:( 0, 0)', '', row(['0', 'B', '-', '-', '-']), ...Array(2).fill(row(Array(5).fill('-'))), ''].join('\n');
    const result = parseOutput(output, { tate: 3, yoko: 5 });
    assert.equal(result.cells.length, 15);
    assert.equal(parseOutput(output).cells, null);
});
