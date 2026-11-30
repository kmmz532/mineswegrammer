#include <stdlib.h>
#include "mine.h"

int inside(int i, int j) {
    return i >= 0 && i < TATE && j >= 0 && j < YOKO;
}

int count_around(int board[TATE][YOKO], int i, int j, int value) {
    int n = 0;
    for (int dx = -1; dx <= 1; dx++)
        for (int dy = -1; dy <= 1; dy++)
            if ((dx != 0 || dy != 0) && inside(i + dx, j + dy) &&
                board[i + dx][j + dy] == value) n++;
    return n;
}

void panelopen(int panel[TATE][YOKO], int *x, int *y, int init) {
    int mine[TATE][YOKO] = {{0}};
    int changed;

    (void)init;

    /* 地雷が確定するまで推論を繰り返す。 */
    do {
        changed = FALSE;
        for (int i = 0; i < TATE; i++) {
            for (int j = 0; j < YOKO; j++) {
                if (panel[i][j] < 1 || panel[i][j] > 8) continue;

                int known = count_around(mine, i, j, TRUE);
                int unknown = count_around(panel, i, j, NOP);
                int remaining = panel[i][j] - known;
                if (remaining < 0 || remaining > unknown || unknown == 0) continue;

                if (remaining == unknown) {
                    for (int dx = -1; dx <= 1; dx++) {
                        for (int dy = -1; dy <= 1; dy++) {
                            int ni = i + dx, nj = j + dy;
                            if ((dx || dy) && inside(ni, nj) &&
                                panel[ni][nj] == NOP && !mine[ni][nj]) {
                                mine[ni][nj] = TRUE;
                                changed = TRUE;
                            }
                        }
                    }
                }
            }
        }
    } while (changed);

    /* 確定した地雷数が数字と一致するマスの隣は安全。 */
    for (int i = 0; i < TATE; i++) {
        for (int j = 0; j < YOKO; j++) {
            if (panel[i][j] < 0 || panel[i][j] > 8) continue;
            if (count_around(mine, i, j, TRUE) != panel[i][j]) continue;
            for (int dx = -1; dx <= 1; dx++) {
                for (int dy = -1; dy <= 1; dy++) {
                    int ni = i + dx, nj = j + dy;
                    if ((dx || dy) && inside(ni, nj) &&
                        panel[ni][nj] == NOP && !mine[ni][nj]) {
                        *x = ni;
                        *y = nj;
                        return;
                    }
                }
            }
        }
    }

    /* 安全と断定できない場合だけ、地雷候補を除外して推測する。 */
    int candidates[TATE * YOKO];
    int count = 0;
    for (int i = 0; i < TATE; i++)
        for (int j = 0; j < YOKO; j++)
            if (panel[i][j] == NOP && !mine[i][j])
                candidates[count++] = i * YOKO + j;

    if (count == 0) {
        *x = -1;
        *y = -1;
        return;
    }

    int selected = candidates[rand() % count];
    *x = selected / YOKO;
    *y = selected % YOKO;
}
