package main

import "math/rand"

func inside(i, j int) bool {
	return i >= 0 && i < TATE && j >= 0 && j < YOKO
}

func countAround(board *[TATE][YOKO]int, i, j, value int) int {
	n := 0
	for dx := -1; dx <= 1; dx++ {
		for dy := -1; dy <= 1; dy++ {
			if (dx != 0 || dy != 0) && inside(i+dx, j+dy) && board[i+dx][j+dy] == value {
				n++
			}
		}
	}
	return n
}

func panelopen(panel *[TATE][YOKO]int, x, y *int, kazu int) {
	var mine [TATE][YOKO]int

	// 地雷が確定するまで推論を繰り返す。
	for changed := true; changed; {
		changed = false
		for i := 0; i < TATE; i++ {
			for j := 0; j < YOKO; j++ {
				if panel[i][j] < 1 || panel[i][j] > 8 {
					continue
				}
				known := countAround(&mine, i, j, TRUE)
				unknown := countAround(panel, i, j, NOP)
				remaining := panel[i][j] - known
				if remaining < 0 || remaining > unknown || unknown == 0 || remaining != unknown {
					continue
				}
				for dx := -1; dx <= 1; dx++ {
					for dy := -1; dy <= 1; dy++ {
						ni, nj := i+dx, j+dy
						if (dx != 0 || dy != 0) && inside(ni, nj) && panel[ni][nj] == NOP && mine[ni][nj] == FALSE {
							mine[ni][nj] = TRUE
							changed = true
						}
					}
				}
			}
		}
	}

	// 確定した地雷数が数字と一致するマスの隣は安全。
	for i := 0; i < TATE; i++ {
		for j := 0; j < YOKO; j++ {
			if panel[i][j] < 0 || panel[i][j] > 8 || countAround(&mine, i, j, TRUE) != panel[i][j] {
				continue
			}
			for dx := -1; dx <= 1; dx++ {
				for dy := -1; dy <= 1; dy++ {
					ni, nj := i+dx, j+dy
					if (dx != 0 || dy != 0) && inside(ni, nj) && panel[ni][nj] == NOP && mine[ni][nj] == FALSE {
						*x, *y = ni, nj
						return
					}
				}
			}
		}
	}

	// 安全と断定できない場合だけ、地雷候補を除外して推測する。
	var candidates []int
	for i := 0; i < TATE; i++ {
		for j := 0; j < YOKO; j++ {
			if panel[i][j] == NOP && mine[i][j] == FALSE {
				candidates = append(candidates, i*YOKO+j)
			}
		}
	}
	if len(candidates) == 0 {
		*x, *y = -1, -1
		return
	}
	selected := candidates[rand.Intn(len(candidates))]
	*x, *y = selected/YOKO, selected%YOKO
}
