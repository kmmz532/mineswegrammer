#include "mine.h"

// i, j が盤面の範囲内かどうか
int inside(int i, int j) {
	return 0 <= i && i < TATE && 0 <= j && j < YOKO;
}

// i, j の周り8マスから、値がvalueのマスの数を取得する
int count_around(int panel[TATE][YOKO], int i, int j, int value) {
	int n = 0;
	for (int dx = -1; dx <= 1; dx++) {
		for (int dy = -1; dy <= 1; dy++) {
			if (!inside(i + dx, j + dy)) continue;
			if (panel[i + dx][j + dy] != value) continue;
			n++;
		}
	}

	return n;
}

void panelopen(int panel[TATE][YOKO], int *x, int *y, int kazu) {
	int mine[TATE][YOKO] = {{0}};

	// 数値と周りの未開封マスの数が同じなら、その未開封マスは全て地雷
	for (int i = 0; i < TATE; i++) {
		for (int j = 0; j < YOKO; j++) {
			if (panel[i][j] < 1 || panel[i][j] > 8) continue; // 周りに爆弾があるとわからない、そもそもないなら飛ばす (1-8の範囲なら進む)
			if (count_around(panel, i, j, NOP) != panel[i][j]) continue;
			for (int dx = -1; dx <= 1; dx++) {
				for (int dy = -1; dy <= 1; dy++) {
					if (!inside(i + dx, j + dy)) continue;
					if (panel[i + dx][j + dy] != NOP) continue;
					mine[i + dx][j + dy] = TRUE;
				}
			}
		}
	}

	// 数値と周りの地雷の数が同じなら、地雷でない未開封マスは開ける
	for (int i = 0; i < TATE; i++) {
		for (int j = 0; j < YOKO; j++) {
			if (panel[i][j] < 0 || panel[i][j] > 8) continue; // 0 より小さく、8より大きいなら未開封マスなので飛ばす (爆弾数0～8は周囲の爆弾数であってそれ自体は安全マス)
			if (count_around(mine, i, j, TRUE) != panel[i][j]) continue; 
			for (int dx = -1; dx <= 1; dx++) {
				for (int dy = -1; dy <= 1; dy++) {
					int ni = i + dx;
					int nj = j + dy;
					if (!inside(ni, nj)) continue;
					if (panel[ni][nj] != NOP || mine[ni][nj]) continue;
					*x = ni;
					*y = nj;
					return;
				}
			}
		}
	}

	// 開けるマスがなければ、各未開封マスの地雷の確率を見積もる
	// 初回は全体の確率 (残りの地雷数) / (地雷と確定していない未開封マス数) を全マスに入れる
	int flagged = 0, unopened = 0;
	for (int i = 0; i < TATE; i++) {
		for (int j = 0; j < YOKO; j++) {
			if (mine[i][j]) flagged++;
			if (panel[i][j] == NOP) unopened++;
		}
	}
	
	double prob[TATE][YOKO];
	for (int i = 0; i < TATE; i++) {
		for (int j = 0; j < YOKO; j++) {
			prob[i][j] = (double) (NUMB - flagged) / (unopened - flagged);
		}
	}

	// 数字の周りの未確定マスは (数字 - 確定した地雷数) / 未確定マス数 とし、複数の数字に接していれば大きい方を使う
	for (int i = 0; i < TATE; i++) {
		for (int j = 0; j < YOKO; j++) {
			if (panel[i][j] < 1 || panel[i][j] > 8) continue;
			int flags = count_around(mine, i, j, TRUE);
			int hidden = count_around(panel, i, j, NOP) - flags;
			if (hidden == 0) continue;
			double p = (double) (panel[i][j] - flags) / hidden;
			for (int dx = -1; dx <= 1; dx++) {
				for (int dy = -1; dy <= 1; dy++) {
					if (!inside(i + dx, j + dy)) continue;
					if (p <= prob[i + dx][j + dy]) continue; 
					prob[i + dx][j + dy] = p;
				}
			}
		}
	}

	// 地雷でない未開封マスのうち、確率が最も低いマスを開く
	double lowest = 2.0;
	for (int i = 0; i < TATE; i++) {
		for (int j = 0; j < YOKO; j++) {
			if (panel[i][j] != NOP || mine[i][j] || prob[i][j] >= lowest) continue;
			lowest = prob[i][j];
			*x = i;
			*y = j;
		}
	}
}
