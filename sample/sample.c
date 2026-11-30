#include "mine.h"

void panelopen(int panel[TATE][YOKO], int *x, int *y, int kazu) {
	int mine[TATE][YOKO] = {{0}};

	// 地雷だと思うマスを記録する
	for (int i = 0; i < TATE; i++) {
		for (int j = 0; j < YOKO; j++) {
			if (panel[i][j] != 1) continue;
			mine[i][j] = TRUE;
		}
	}

	// 開けられるマスを探す
	for (int i = 0; i < TATE; i++) {
		for (int j = 0; j < YOKO; j++) {
			if (panel[i][j] != NOP) continue;
			*x = i;
			*y = j;
			return;
		}
	}
}
