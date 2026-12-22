import type { AnimeSummary } from "../types/anime.ts";

type Runtime = Pick<AnimeSummary, "format" | "episodes" | "duration" | "status">;
export type WatchMode = "episode" | "finish";

/** AniList reports average minutes per episode. Never guess missing runtimes. */
export function estimatedMinutes(anime: Runtime, mode: WatchMode = "finish"): number | null {
  const { duration, episodes, status } = anime;
  if (!duration || duration <= 0 || !Number.isFinite(duration)) return null;
  if (status === "NOT_YET_RELEASED" || status === "CANCELLED") return null;
  if (mode === "episode" && anime.format !== "MOVIE") return duration;
  if (status && status !== "FINISHED") return null;
  if (anime.format === "MOVIE") return duration;
  return episodes && episodes > 0 ? duration * episodes : null;
}

export function fitsTimeBudget(anime: Runtime, minutes: number, mode: WatchMode = "finish"): boolean {
  const est = estimatedMinutes(anime, mode);
  return est !== null && est <= minutes;
}

export function runtimeLabel(anime: Runtime, mode: WatchMode): string {
  const minutes = estimatedMinutes(anime, mode);
  if (minutes === null) return "";
  if (anime.format === "MOVIE") return `Film · ${minutes} min`;
  if (mode === "episode" || anime.episodes === 1) return `1 episode · ~${minutes} min`;
  return `${anime.episodes} episodes · ~${minutes} min total`;
}
