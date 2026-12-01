// Package symbols は、ユーザーのコードから使用できる標準パッケージのシンボルを保持する。
// 各ファイルは yaegi extract で生成する（README の構成を参照）。
package symbols

import "reflect"

// Symbols は interp.Interpreter.Use に渡すシンボル表である。
var Symbols = map[string]map[string]reflect.Value{}
