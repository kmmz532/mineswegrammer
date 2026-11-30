#include <stdlib.h>
#include "mine.h"

// i, j が盤面の範囲内かどうか
int inside(int i, int j) {
	return i >= 0 && i < TATE && j >= 0 && j < YOKO;
}

// i, j の周り8マスから、値がvalueのマスの数を取得する
int count_around(int board[TATE][YOKO], int i, int j, int value) {
	int n = 0;
	for (int dx = -1; dx <= 1; dx++)
		for (int dy = -1; dy <= 1; dy++)
			if (inside(i + dx, j + dy) && board[i + dx][j + dy] == value) n++;

	return n;
}

void panelopen(int panel[TATE][YOKO], int *x, int *y, int init) {
	int mine[TATE][YOKO] = {{0}};

	// 数値と周りの未開封マスの数が同じなら、その未開封マスは全て地雷
	for (int i = 0; i < TATE; i++) {
		for (int j = 0; j < YOKO; j++) {
			if (panel[i][j] < 1 || panel[i][j] > 8 || count_around(panel, i, j, NOP) != panel[i][j]) continue;
			for (int dx = -1; dx <= 1; dx++)
				for (int dy = -1; dy <= 1; dy++)
					if (inside(i + dx, j + dy) && panel[i + dx][j + dy] == NOP) mine[i + dx][j + dy] = TRUE;
		}
  }

	// 数値と周りの地雷の数が同じなら、地雷でない未開封マスは開ける
	for (int i = 0; i < TATE; i++) {
		for (int j = 0; j < YOKO; j++) {
			if (panel[i][j] < 0 || panel[i][j] > 8 || count_around(mine, i, j, TRUE) != panel[i][j]) continue;
			for (int dx = -1; dx <= 1; dx++) {
				for (int dy = -1; dy <= 1; dy++) {
				  int ni = i + dx;
					int nj = j + dy;
					if (!inside(ni, nj) || panel[ni][nj] != NOP || mine[ni][nj]) continue;
					*x = ni;
					*y = nj;
					return;
				}
      }
		}
  }

	// 開けるマスがなければ、未開封マスをランダムに選ぶ
	while (1) {
		*x = rand() % TATE;
		*y = rand() % YOKO;
		if (panel[*x][*y] == NOP && !mine[*x][*y]) return;
	}
}
