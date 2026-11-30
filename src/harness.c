#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#ifndef TATE
#define TATE 10
#define YOKO 10
#define NUMB 5
#define NOP 11
#define NOBOMB 0
#define BOMB 99
#endif

/*
 * minemainの動作と出力を再現する実行ハーネス
 * 実行回数は argv[1] で受け取り、1回のときは1回版、2回以上のときは100回版・1万回版と同じ処理を行う
 * 1万回版は各ゲームの行を \r で上書き表示するが、Web画面のログでは \n で改行する
 */

/* 実マップを作成する。行、列の順に rand() で地雷位置を決める。 */
static void harness_createpanel(int map[TATE][YOKO]) {
  for (int i = 0; i < TATE; i++)
    for (int j = 0; j < YOKO; j++) map[i][j] = NOBOMB;
  for (int n = 1; n <= NUMB;) {
    int a = rand() % TATE;
    int b = rand() % YOKO;
    if (map[a][b] == BOMB) continue;
    map[a][b] = BOMB;
    n++;
  }
}

static void harness_initpanel(int panel[TATE][YOKO]) {
  for (int i = 0; i < TATE; i++)
    for (int j = 0; j < YOKO; j++) panel[i][j] = NOP;
}

/* 範囲外なら 99、地雷なら 1、それ以外は 0 を返す。 */
static int harness_checkbomb(int map[TATE][YOKO], int x, int y) {
  if (x < 0 || x >= TATE) return 99;
  if (y < 0 || y >= YOKO) return 99;
  return map[x][y] == BOMB ? 1 : 0;
}

/* 開封済み（8以下）なら 99、未開封なら 1 を返す。 */
static int harness_checkpanel(int panel[TATE][YOKO], int x, int y) {
  return panel[x][y] <= 8 ? 99 : 1;
}

/* 周囲8マスの地雷数を panel に書き込む。 */
static void harness_setpanel(int map[TATE][YOKO], int panel[TATE][YOKO], int x, int y) {
  int count = 0;
  for (int dx = -1; dx <= 1; dx++)
    for (int dy = -1; dy <= 1; dy++) {
      int a = x + dx, b = y + dy;
      if ((dx || dy) && a >= 0 && a < TATE && b >= 0 && b < YOKO && map[a][b] == BOMB) count++;
    }
  panel[x][y] = count;
}

/* 地雷は B、未開封は -、開封済みは周囲の地雷数を表示する。 */
static void harness_printpanel(int panel[TATE][YOKO], int map[TATE][YOKO]) {
  for (int i = 0; i < TATE; i++) {
    for (int j = 0; j < YOKO; j++) {
      if (map[i][j] == BOMB) printf("B ");
      else if (panel[i][j] == NOP) printf("- ");
      else printf("%d ", panel[i][j]);
    }
    putchar('\n');
  }
}

int main(int argc, char **argv) {
  /*
   * 元の実行環境が前提としているメモリ配置を再現する。
   * 1本のint配列の前半を実マップ、後半をpanelにすることで、
   * (int *)panel - TATE * YOKO が同じ配列内の実マップ先頭を指す。
   */
  int memory[2 * TATE * YOKO];
  int (*map)[YOKO] = (int (*)[YOKO])memory;
  int (*panel)[YOKO] = (int (*)[YOKO])(memory + TATE * YOKO);
  /* x, y はゲームをまたいで値を引き継ぐ。 */
  int x = 0, y = 0;
  int max = TATE * YOKO - NUMB;
  int games = argc > 1 ? atoi(argv[1]) : 1;
  if (games < 1) games = 1;
  int single = games == 1;
  int success = 0, total = 0;

  srand(time(NULL));
  for (int game = 1; game <= games; game++) {
    harness_createpanel(map);
    harness_initpanel(panel);

    int i;
    for (i = 1; i <= max; i++) {
      /* 第4引数はターン番号。やり直しになったターンでは同じ番号が再度渡される。 */
      panelopen(panel, &x, &y, i);
      int result = harness_checkbomb(map, x, y);
      if (result == 1) {
        if (single) printf("%3d回目:(%2d,%2d)---BOMB!\n", i, x, y);
        break;
      }
      /* 範囲外または開封済みの座標は、エラーにせず同じターンをやり直す。 */
      if (result == 99 || harness_checkpanel(panel, x, y) == 99) {
        i--;
        continue;
      }
      if (single) printf("%3d回目:(%2d,%2d)\n", i, x, y);
      harness_setpanel(map, panel, x, y);
    }

    if (single) {
      putchar('\n');
      harness_printpanel(panel, map);
      putchar('\n');
      return 0;
    }
    printf("%3d回目：%2d\n", game, i - 1);
    if (i > max) success++;
    total += i - 1;
  }
  printf("成功回数：%d\n", success);
  printf("平均開示数：%6.2f\n", total / (float)games);
  /* 1万回版のみ、成功回数/100 を点数として表示する。 */
  if (games == 10000) printf("%d点\n", success / 100);
  return 0;
}
