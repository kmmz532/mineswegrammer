/*
 * Go の panelopen を Yaegi（Go インタプリタ）で読み込み、src/harness.c と同じ動作と出力で実行する。
 * GOOS=wasip1 GOARCH=wasm でビルドし、ブラウザの WASI 上で実行する。
 * ユーザーのコードは標準入力で受け取る。
 * 引数: 実行回数 [TATE YOKO NUMB]
 * 終了コード: 0 = 正常終了、2 = コードの読み込みエラー、3 = 実行時エラー
 */
package main

import (
	"bufio"
	"fmt"
	"io"
	"math/rand"
	"os"
	"reflect"
	"strconv"
	"time"
	"unsafe"

	"github.com/traefik/yaegi/interp"

	"mineswegrammer/go-runner/symbols"
)

const (
	NOP    = 11
	NOBOMB = 0
	BOMB   = 99
)

var (
	tate = 10
	yoko = 10
	numb = 5
	out  = bufio.NewWriter(os.Stdout)
)

/* mine.h に相当する定義。ユーザーのコードより先に読み込む。 */
func prelude() string {
	return fmt.Sprintf(`package main

const (
	TATE   = %d
	YOKO   = %d
	NUMB   = %d
	NOP    = 11
	NOBOMB = 0
	BOMB   = 99
	TRUE   = 1
	FALSE  = 0
	OUT    = 99
)
`, tate, yoko, numb)
}

func fail(code int, format string, args ...any) {
	out.Flush()
	fmt.Fprintf(os.Stderr, format+"\n", args...)
	os.Exit(code)
}

/* panelopen を読み込み、引数の型が func(*[TATE][YOKO]int, *int, *int, int) であることを確認する。 */
func load(source string, boardType reflect.Type) reflect.Value {
	i := interp.New(interp.Options{Stdout: out, Stderr: os.Stderr})
	if err := i.Use(symbols.Symbols); err != nil {
		fail(2, "%v", err)
	}
	if _, err := i.Eval(prelude()); err != nil {
		fail(2, "%v", err)
	}
	if _, err := i.Eval(source); err != nil {
		fail(2, "%v", err)
	}
	fn, err := i.Eval("main.panelopen")
	if err != nil {
		fail(2, "panelopen が定義されていません。\n%v", err)
	}
	intPtr := reflect.TypeOf((*int)(nil))
	want := reflect.FuncOf([]reflect.Type{reflect.PointerTo(boardType), intPtr, intPtr, reflect.TypeOf(0)}, nil, false)
	if fn.Kind() != reflect.Func || !fn.Type().ConvertibleTo(want) {
		fail(2, "panelopen の型が %v です。func(panel *[TATE][YOKO]int, x, y *int, kazu int) で定義してください。", fn.Type())
	}
	return fn
}

/* 実マップを作成する。行、列の順に乱数で地雷位置を決める。 */
func createPanel(m []int) {
	clear(m)
	for n := 1; n <= numb; {
		a, b := rand.Intn(tate), rand.Intn(yoko)
		if m[a*yoko+b] == BOMB {
			continue
		}
		m[a*yoko+b] = BOMB
		n++
	}
}

/* 範囲外なら 99、地雷なら 1、それ以外は 0 を返す。 */
func checkBomb(m []int, x, y int) int {
	if x < 0 || x >= tate || y < 0 || y >= yoko {
		return 99
	}
	if m[x*yoko+y] == BOMB {
		return 1
	}
	return 0
}

/* 周囲8マスの地雷数を panel に書き込む。 */
func setPanel(m, panel []int, x, y int) {
	count := 0
	for dx := -1; dx <= 1; dx++ {
		for dy := -1; dy <= 1; dy++ {
			a, b := x+dx, y+dy
			if (dx != 0 || dy != 0) && a >= 0 && a < tate && b >= 0 && b < yoko && m[a*yoko+b] == BOMB {
				count++
			}
		}
	}
	panel[x*yoko+y] = count
}

/* 地雷は B、未開封は -、開封済みは周囲の地雷数を表示する。 */
func printPanel(panel, m []int) {
	for i := 0; i < tate*yoko; i++ {
		switch {
		case m[i] == BOMB:
			out.WriteString("B ")
		case panel[i] == NOP:
			out.WriteString("- ")
		default:
			fmt.Fprintf(out, "%d ", panel[i])
		}
		if i%yoko == yoko-1 {
			out.WriteByte('\n')
		}
	}
}

func run(fn reflect.Value, boardType reflect.Type, games int) {
	/*
	 * harness.c と同じく、1本の配列の前半を実マップ、後半を panel にする。
	 * panel は *[TATE][YOKO]int として、配列の後半を指すポインタで渡す。
	 */
	cells := tate * yoko
	memory := make([]int, 2*cells)
	m, panel := memory[:cells], memory[cells:]
	panelPtr := reflect.NewAt(boardType, unsafe.Pointer(&panel[0]))
	/* x, y はゲームをまたいで値を引き継ぐ。 */
	x, y := 0, 0
	args := []reflect.Value{panelPtr, reflect.ValueOf(&x), reflect.ValueOf(&y), reflect.Value{}}
	max := cells - numb
	single := games == 1
	success, total := 0, 0

	for game := 1; game <= games; game++ {
		createPanel(m)
		for i := range panel {
			panel[i] = NOP
		}

		i := 1
		for ; i <= max; i++ {
			/* 第4引数はターン番号。やり直しになったターンでは同じ番号が再度渡される。 */
			args[3] = reflect.ValueOf(i)
			fn.Call(args)
			result := checkBomb(m, x, y)
			if result == 1 {
				if single {
					fmt.Fprintf(out, "%3d回目:(%2d,%2d)---BOMB!\n", i, x, y)
				}
				break
			}
			/* 範囲外または開封済みの座標は、エラーにせず同じターンをやり直す。 */
			if result == 99 || panel[x*yoko+y] <= 8 {
				i--
				continue
			}
			if single {
				fmt.Fprintf(out, "%3d回目:(%2d,%2d)\n", i, x, y)
			}
			setPanel(m, panel, x, y)
		}

		if single {
			out.WriteByte('\n')
			printPanel(panel, m)
			out.WriteByte('\n')
			return
		}
		fmt.Fprintf(out, "%3d回目：%2d\n", game, i-1)
		if i > max {
			success++
		}
		total += i - 1
	}
	fmt.Fprintf(out, "成功回数：%d\n", success)
	fmt.Fprintf(out, "平均開示数：%6.2f\n", float32(total)/float32(games))
	/* 1万回版のみ、成功回数/100 を点数として表示する。 */
	if games == 10000 {
		fmt.Fprintf(out, "%d点\n", success/100)
	}
}

/* i 番目の引数を整数として読む。指定がなければ既定値を返す。 */
func intArg(i, fallback int) int {
	if len(os.Args) > i {
		if n, err := strconv.Atoi(os.Args[i]); err == nil {
			return n
		}
	}
	return fallback
}

func main() {
	source, err := io.ReadAll(os.Stdin)
	if err != nil {
		fail(2, "%v", err)
	}
	games := max(intArg(1, 1), 1)
	tate, yoko, numb = intArg(2, tate), intArg(3, yoko), intArg(4, numb)
	boardType := reflect.ArrayOf(tate, reflect.ArrayOf(yoko, reflect.TypeOf(0)))
	rand.Seed(time.Now().UnixNano())
	fn := load(string(source), boardType)

	defer func() {
		if r := recover(); r != nil {
			fail(3, "実行時エラー: %v", r)
		}
	}()
	run(fn, boardType, games)
	out.Flush()
}
