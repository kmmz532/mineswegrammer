export const MAX_GAMES = 10000;

export function normalizeGames(value) {
    const games = Math.trunc(Number(value));
    if (!Number.isFinite(games) || games < 1) return 1;
    return Math.min(games, MAX_GAMES);
}
