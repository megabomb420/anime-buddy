import { useEffect, useState } from "react";
import { liveQuery } from "dexie";
import { Check } from "lucide-react";
import { Link } from "react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SectionHeader } from "./PosterRow";
import { markWatched, persistence } from "@/lib/db/persistence";
import { animeCatalogService } from "@/lib/services/AnimeCatalogService";
import { undoToast } from "@/lib/undo";
import { airingCountdownLabel } from "@/lib/airing";
import type { AiringInfo, AnimeSummary } from "@/types/anime";

type Row = { anime: AnimeSummary; progress: number };

export function ContinueWatching({ airing }: { airing: Record<number, AiringInfo> }) {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    let revision = 0;
    const sub = liveQuery(() => persistence.getLibrary("watching")).subscribe(async (entries) => {
      const request = ++revision;
      const recent = entries.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6);
      const results = await Promise.all(recent.map(async (entry) => {
        const anime = await animeCatalogService.getAnime(entry.anilistId).catch(() => null);
        return anime && { anime, progress: entry.progress };
      }));
      if (request === revision) setRows(results.filter((r): r is Row => !!r));
    });
    return () => { revision++; sub.unsubscribe(); };
  }, []);

  async function log({ anime, progress }: Row) {
    try {
      const undo = await markWatched(anime.anilistId, progress, anime.episodes);
      if (!undo) return;
      const title = anime.title.english ?? anime.title.romaji;
      undoToast(progress + 1 === anime.episodes ? `Finished ${title}` : `${title} · Ep ${progress + 1} watched`, async () => {
        try {
          if (!await undo()) toast("Progress has changed since then.");
        } catch { toast.error("Couldn’t undo. Check your library."); }
      });
    } catch { toast.error("Couldn’t save progress. Try again."); }
  }

  if (!rows.length) return null;
  return (
    <section className="mt-4">
      <SectionHeader title="Continue watching" href="/library" />
      <div className="flex snap-x gap-3 overflow-x-auto px-4 pb-2">
        {rows.map(({ anime, progress }) => {
          const id = anime.anilistId;
          const title = anime.title.english ?? anime.title.romaji;
          const next = airing[id];
          const waiting = next && next.episode <= progress + 1 && next.airingAt > Date.now();
          const done = !!anime.episodes && progress >= anime.episodes;
          return (
            <article key={id} className="flex w-[min(82vw,320px)] shrink-0 snap-center gap-3 rounded-2xl border border-border bg-card p-3">
              <Link to={`/anime/${id}`} aria-label={title} className="w-20 shrink-0 overflow-hidden rounded-lg bg-muted">
                {anime.coverImage && <img src={anime.coverImage} alt="" className="h-full w-full object-cover" />}
              </Link>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Link to={`/anime/${id}`} className="line-clamp-2 text-sm font-semibold">{title}</Link>
                <span className="text-xs text-muted-foreground">Watched {progress}{anime.episodes ? ` / ${anime.episodes}` : ""}</span>
                {anime.episodes && <progress className="h-1 w-full accent-indigo-400" value={progress} max={anime.episodes} />}
                <Button className="mt-auto h-11 rounded-xl text-xs" variant="secondary"
                  disabled={done || waiting || anime.status === "NOT_YET_RELEASED"}
                  onClick={() => void log({ anime, progress })}>
                  {done ? "Caught up" : waiting ? `Ep ${next.episode} · ${airingCountdownLabel(next.airingAt)}` :
                    <><Check className="h-4 w-4" /> Mark ep {progress + 1} watched</>}
                </Button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
