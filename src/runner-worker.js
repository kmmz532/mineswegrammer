import { compile } from 'browsercc';
import { WASI, File, OpenFile, ConsoleStdout } from '@bjorn3/browser_wasi_shim';

import mineHeader from '../mine.h?raw';

self.onmessage = async (event) => {
  const { source, jobId } = event.data;
  try {
    const harness = `\n#include <stdio.h>\n#include <stdlib.h>\n#include <time.h>\n#ifndef TATE\n#define TATE 10\n#define YOKO 10\n#define NUMB 5\n#define NOP 11\n#define BOMB 99\n#endif\nint main(void) {\n  int real[TATE][YOKO] = {{0}};\n  int panel[TATE][YOKO];\n  int n = 0;\n  srand((unsigned)time(NULL));\n  while (n < NUMB) { int a = rand()%TATE, b = rand()%YOKO; if (real[a][b] != BOMB) { real[a][b] = BOMB; n++; } }\n  for (int i=0;i<TATE;i++) for (int j=0;j<YOKO;j++) panel[i][j]=NOP;\n  int opened=0, ended=0, lastx=-1, lasty=-1;\n  for (int turn=1; turn<=TATE*YOKO-NUMB; turn++) {\n    int x=-1,y=-1; panelopen(panel,&x,&y,turn);\n    if (x<0||x>=TATE||y<0||y>=YOKO) { printf("ERROR invalid-coordinate %d %d\\n",x,y); ended=1; break; }\n    if (panel[x][y]!=NOP) { printf("ERROR already-open %d %d\\n",x,y); ended=1; break; }\n    lastx=x; lasty=y;\n    if (real[x][y]==BOMB) { printf("MOVE %d %d %d BOMB\\n",turn,x,y); ended=2; break; }\n    int count=0; for(int dx=-1;dx<=1;dx++) for(int dy=-1;dy<=1;dy++){int a=x+dx,b=y+dy;if(a>=0&&a<TATE&&b>=0&&b<YOKO&&real[a][b]==BOMB)count++;}\n    panel[x][y]=count; opened++; printf("MOVE %d %d %d %d\\n",turn,x,y,count);\n  }\n  if (opened==TATE*YOKO-NUMB) ended=3;\n  printf("SUMMARY %d %d %d %d\\n",ended,opened,lastx,lasty);\n  printf("BOARD"); for(int i=0;i<TATE;i++)for(int j=0;j<YOKO;j++)printf(" %d",panel[i][j]); printf("\\n");\n  return 0;\n}\n`;
    const result = await compile({
      source: source + '\n' + harness,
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
