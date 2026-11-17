export function isLikelyFamilyShared(game: {
  playtimeMinutes: number;
  lastPlayedAt: string | null;
  achievementsUnlocked: number;
}): boolean {
  return (
    game.playtimeMinutes === 0 &&
    game.lastPlayedAt == null &&
    game.achievementsUnlocked > 0
  );
}
