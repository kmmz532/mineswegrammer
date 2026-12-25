import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_GAMES, normalizeGames } from '../src/game-config.js';

test('ゲーム回数は1から10000の範囲に制限する', () => {
    assert.equal(normalizeGames('1'), 1);
    assert.equal(normalizeGames('10000'), 10000);
    assert.equal(normalizeGames('10001'), MAX_GAMES);
    assert.equal(normalizeGames('99999999'), MAX_GAMES);
});

test('空・不正・小数の入力を安全な整数に正規化する', () => {
    assert.equal(normalizeGames(''), 1);
    assert.equal(normalizeGames('abc'), 1);
    assert.equal(normalizeGames('0'), 1);
    assert.equal(normalizeGames('-5'), 1);
    assert.equal(normalizeGames('2.9'), 2);
});
