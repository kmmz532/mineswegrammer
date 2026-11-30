// メモリから開封済みマップを取ってくる
#include "mine.h"

/*
windozeなのでwslで実行したときのコマンド

wsl gcc panelopen.c minemain10K.o -o panelopen
wsl ./panelopen
*/
void panelopen(int panel[TATE][YOKO], int *x, int *y, int init) {
  int *map = (int*) panel - TATE * YOKO; // 逆アセンブルして、開封済みマップがpanelの前にあった

  for (int i = 0; i < TATE; i++) {
    for (int j = 0; j < YOKO; j++) {
      int cell = panel[i][j]; // 調べているマスの値

      // 未開封マス以外 もしくは 爆弾 なら空けずにcontinueして回避する
      if (cell != NOP || map[i * YOKO + j] == BOMB) continue;

      *x = i;
      *y = j;
      return;
    }
  }
}
