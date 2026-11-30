#include "mine.h"

void panelopen(int panel[TATE][YOKO], int *x, int *y, int kazu) {
	int cx = TATE / 2;
	int cy = YOKO / 2;

	// 中央から徐々に探索範囲を広げる
	for (int r = 0; r < TATE + YOKO; r++) {
		for (int i = -r; i <= r; i++) {
			for (int j = -r; j <= r; j++) {
				int ni = cx + i;
				int nj = cy + j;

				if (ni < 0 || ni >= TATE || nj < 0 || nj >= YOKO) continue;
				if (panel[ni][nj] != NOP) continue;

				*x = ni;
				*y = nj;
				return;
			}
		}
	}
}
