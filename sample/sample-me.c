#include "mine.h"

// x, y が盤面の範囲内かどうか
int inside(int x, int y) {
	return 0 <= x && x < YOKO && 0 <= y && y < TATE;
}

// x, y の周り8マスから、値がvalueのマスの数を取得する
int count_around(int panel[TATE][YOKO], int x, int y, int value) {
	int n = 0;
	for (int dy = -1; dy <= 1; ++dy) {
		for (int dx = -1; dx <= 1; ++dx) {
			if (!inside(y + dy, x + dx)) continue;
			if (panel[y + dy][x + dx] != value) continue;
			n++;
		}
	}

	return n;
}

void panelopen(int panel[TATE][YOKO], int *py, int *px, int kazu) {
	static int mine[TATE][YOKO] = {{0}};

    // 初回ならば初期化しておく (2回以上、回すときの対応)
    if (kazu == 0) {
        for (int y = 0; y < TATE; ++y) {
            for (int x = 0; x < YOKO; ++x) {
                mine[y][x] = FALSE;
            }
        }
    }

	// 数値と周りの未開封マスの数が同じなら、その未開封マスは全て地雷
	for (int y = 0; y < TATE; ++y) {
		for (int x = 0; x < YOKO; ++x) {
			if (panel[y][x] < 1 || panel[y][x] > 8) continue; // 周りに爆弾があるとわからない、そもそもないなら飛ばす (1-8の範囲なら進む)
            if (count_around(mine, x, y, TRUE) == panel[y][x]) continue; // 確定しているので飛ばす
            if (count_around(panel, x, y, NOP) != panel[y][x]) continue;
			for (int dy = -1; dy <= 1; ++dy) {
				for (int dx = -1; dx <= 1; ++dx) {
					if (!inside(x + dx, y + dy)) continue;
					if (panel[y + dy][x + dx] != NOP) continue;
                    if (mine[y + dy][x + dx]) continue;
					mine[y + dy][x + dx] = TRUE;
				}
			}
		}
	}

	// 数値と周りの地雷の数が同じなら、地雷でない未開封マスは開ける
	for (int y = 0; y < TATE; ++y) {
		for (int x = 0; x < YOKO; ++x) {
			if (panel[y][x] < 0 || panel[y][x] > 8) continue; // 0 より小さく、8より大きいなら未開封マスなので飛ばす (爆弾数0～8は周囲の爆弾数であってそれ自体は安全マス)
			if (count_around(mine, x, y, TRUE) != panel[y][x]) continue; 
			for (int dy = -1; dy <= 1; ++dy) {
				for (int dx = -1; dx <= 1; ++dx) {
					int ny = y + dy;
					int nx = x + dx;
					if (!inside(nx, ny)) continue;
					if (panel[ny][nx] != NOP || mine[ny][nx]) continue;
					*px = nx;
					*py = ny;
					return;
				}
			}
		}
	}

	// 開けるマスがなければ、各未開封マスの地雷の確率を見積もる
	// 初回は全体の確率 (残りの地雷数) / (地雷と確定していない未開封マス数) を全マスに入れる
	int flagged = 0, unopened = 0;
	for (int y = 0; y < TATE; ++y) {
		for (int x = 0; x < YOKO; ++x) {
			if (mine[y][x]) flagged++;
			if (panel[y][x] == NOP) unopened++;
		}
	}
	
	double prob[TATE][YOKO];
	for (int y = 0; y < TATE; ++y) {
		for (int x = 0; x < YOKO; ++x) {
			prob[y][x] = (double) (NUMB - flagged) / (unopened - flagged);
		}
	}

	// 数字の周りの未確定マスは (数字 - 確定した地雷数) / 未確定マス数 とし、複数の数字に接していれば大きい方を使う
	for (int y = 0; y < TATE; ++y) {
		for (int x = 0; x < YOKO; ++x) {
			if (panel[y][x] < 1 || panel[y][x] > 8) continue;
			int flags = count_around(mine, x, y, TRUE);
			int hidden = count_around(panel, x, y, NOP) - flags;
			if (hidden == 0) continue;
			double p = (double) (panel[y][x] - flags) / hidden;
			for (int dy = -1; dy <= 1; ++dy) {
				for (int dx = -1; dx <= 1; ++dx) {
					if (!inside(x + dx, y + dy)) continue;
					if (p <= prob[y + dy][x + dx]) continue; 
					prob[y + dy][x + dx] = p;
				}
			}
		}
	}

	// 地雷でない未開封マスのうち、確率が最も低いマスを開く
	double lowest = 2.0;
	for (int y = 0; y < TATE; ++y) {
		for (int x = 0; x < YOKO; ++x) {
			if (panel[y][x] != NOP || mine[y][x] || prob[y][x] >= lowest) continue;
			lowest = prob[y][x];
			*px = x;
			*py = y;
		}
	}
}
