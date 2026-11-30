import { compile } from 'browsercc';
import { WASI, File, OpenFile, ConsoleStdout } from '@bjorn3/browser_wasi_shim';

import mineHeader from '../mine.h?raw';

self.onmessage = async (event) => {
  const { source, jobId } = event.data;
  try {
    const harness = `
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#ifndef TATE
#define TATE 10
#define YOKO 10
#define NUMB 5
#define NOP 11
#define BOMB 99
#endif
int main(void) {
  int real[TATE][YOKO] = {{0}};
  int panel[TATE][YOKO];
  int n = 0;
  /* clock()も混ぜ、同じ秒に再実行しても同じ盤面になりにくくする。 */
  srand((unsigned)time(NULL) ^ (unsigned)clock());
  while (n < NUMB) {
    int a = rand() % TATE, b = rand() % YOKO;
    if (real[a][b] != BOMB) { real[a][b] = BOMB; n++; }
  }
  for (int i=0;i<TATE;i++) for (int j=0;j<YOKO;j++) panel[i][j]=NOP;

  int opened=0, ended=0, lastx=-1, lasty=-1;
  for (int turn=1; turn<=TATE*YOKO-NUMB; turn++) {
    int x=-1,y=-1;
    panelopen(panel,&x,&y,turn);
    if (x<0||x>=TATE||y<0||y>=YOKO) {
      printf("ERROR invalid-coordinate %d %d\\n",x,y);
      ended=1;
      break;
    }
    if (panel[x][y]!=NOP) {
      printf("ERROR already-open %d %d\\n",x,y);
      ended=1;
      break;
    }

    /* マインスイーパーの一般的な仕様に合わせ、初手だけは必ず安全にする。 */
    if (turn==1 && real[x][y]==BOMB) {
      real[x][y]=0;
      int moved=0;
      for (int i=0;i<TATE && !moved;i++) {
        for (int j=0;j<YOKO;j++) {
          if (real[i][j]!=BOMB && (i!=x || j!=y)) {
            real[i][j]=BOMB;
            moved=1;
            break;
          }
        }
      }
    }

    lastx=x; lasty=y;
    if (real[x][y]==BOMB) {
      printf("MOVE %d %d %d BOMB\\n",turn,x,y);
      ended=2;
      break;
    }
    int count=0;
    for(int dx=-1;dx<=1;dx++) for(int dy=-1;dy<=1;dy++) {
      int a=x+dx,b=y+dy;
      if(a>=0&&a<TATE&&b>=0&&b<YOKO&&real[a][b]==BOMB)count++;
    }
    panel[x][y]=count;
    opened++;
    printf("MOVE %d %d %d %d\\n",turn,x,y,count);
  }
  if (opened==TATE*YOKO-NUMB) ended=3;
  printf("SUMMARY %d %d %d %d\\n",ended,opened,lastx,lasty);
  printf("BOARD");
  for(int i=0;i<TATE;i++)for(int j=0;j<YOKO;j++)printf(" %d",panel[i][j]);
  printf("\\n");
  return 0;
}
`;
    const result = await compile({
      source: source + '\\n' + harness,
      fileName: 'main.c',
      flags: ['-std=c++17', '-O2'],
      extraFiles: { 'mine.h': mineHeader }
    });
    if (!result.module) {
      self.postMessage({ jobId, type: 'compile-error', output: result.compileOutput || 'コンパイルに失敗しました。' });
      return;
    }
    let stdout = '', stderr = '';
    const decoder = new TextDecoder();
    const fds = [
      new OpenFile(new File(new Uint8Array())),
      new ConsoleStdout(data => { stdout += decoder.decode(data); }),
      new ConsoleStdout(data => { stderr += decoder.decode(data); })
    ];
    const wasi = new WASI([], [], fds);
    const instance = await WebAssembly.instantiate(result.module, { wasi_snapshot_preview1: wasi.wasiImport });
    try { wasi.start(instance); } catch (e) { if (!String(e).includes('Exit code')) throw e; }
    self.postMessage({ jobId, type: 'result', output: stdout, errors: stderr, compileOutput: result.compileOutput });
  } catch (error) {
    self.postMessage({ jobId, type: 'error', output: String(error?.stack || error) });
  }
};
