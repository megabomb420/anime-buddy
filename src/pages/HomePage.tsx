import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  CalendarDays,
  Camera,
  Gem,
  MessageCircle,
  Sparkles,
  Moon,
  Heart,
  RefreshCw,
  Dna,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AgeBadge } from "@/components/AgeBadge";
import { FeaturedHero } from "@/components/anime/Hero";
import { PosterRow, SectionHeader } from "@/components/anime/PosterRow";
import { HeroSkeleton } from "@/components/anime/Skeletons";
import { AppVersionFooter } from "@/components/AppVersionFooter";
import { undoToast } from "@/lib/undo";
import { ContinueWatching } from "@/components/anime/ContinueWatching";
import type { WatchMode } from "@/lib/time-budget";
import { airingWeekdayLabel, AIRING_WEEK_MS } from "@/lib/airing";
import type { AiringInfo } from "@/types/anime";
import { persistence } from "@/lib/db/persistence";
import { recommendationService } from "@/lib/services/RecommendationService";
import { animeCatalogService } from "@/lib/services/AnimeCatalogService";
import { db } from "@/lib/db/database";
import type { AnimeSummary } from "@/types/anime";
import type { RecommendationRecord } from "@/types/entities";

const TONIGHT_OPTIONS = [
  { label: "30 min", minutes: 30 },
  { label: "1 hour", minutes: 60 },
  { label: "90 min", minutes: 90 },
  { label: "2 hours", minutes: 120 },
  { label: "3 hours", minutes: 180 },
  { label: "All night", minutes: 9999 },
];

/** How often Featured cycles through the trending pool. */
const FEATURED_ROTATE_MS = 10_000;
const FEATURED_POOL_SIZE = 8;

function RecommendationCard({
  rec,
  onFeedback,
}: {
  rec: RecommendationRecord;
  onFeedback?: (anilistId: number, kind: "like" | "dislike" | "already_seen" | "not_for_me") => void;
}) {
  const navigate = useNavigate();
  const [animeMap, setAnimeMap] = useState<Record<number, AnimeSummary>>({});

  useEffect(() => {
    void (async () => {
      const map: Record<number, AnimeSummary> = {};
      for (const item of rec.items) {
        const a = await animeCatalogService.getAnime(item.anilistId).catch(() => null);
        if (a) map[item.anilistId] = a;
      }
      setAnimeMap(map);
    })();
  }, [rec.id]);

  return (
    <div className="space-y-3">
      {rec.items.map((item) => {
        const anime = animeMap[item.anilistId];
        return (
          <div key={item.anilistId} className="rounded-xl border border-border bg-card p-3">
            <button
              className="flex w-full gap-3 text-left"
              onClick={() => navigate(`/anime/${item.anilistId}`)}
            >
              {anime?.coverImage ? (
                <img src={anime.coverImage} alt="" className="h-24 w-16 shrink-0 rounded-md object-cover" loading="lazy" />
              ) : (
                <div className="h-24 w-16 shrink-0 rounded-md bg-muted" />
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate font-medium">
                  {anime?.title.english ?? anime?.title.romaji ?? `Anime #${item.anilistId}`}
                </p>
                <p className="text-xs text-muted-foreground">{item.reason}</p>
                <div className="flex items-center gap-1">
                  <AgeBadge guide={anime?.ageGuide} />
                  {anime?.availability && (
                    <Badge variant={anime.availability.state === "verified" ? "default" : "outline"} className="text-[10px]">
                      {anime.availability.state}
                    </Badge>
                  )}
                </div>
              </div>
            </button>
            {onFeedback && (
              <div className="mt-2 flex gap-2">
                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => onFeedback(item.anilistId, "like")}>
                  <Heart className="mr-1 h-3 w-3" /> Interested
                </Button>
                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => onFeedback(item.anilistId, "not_for_me")}>
                  Not for me
                </Button>
                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => onFeedback(item.anilistId, "already_seen")}>
                  Seen
                </Button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function HomePage() {
  const navigate = useNavigate();
  const [counts, setCounts] = useState({ library: 0, ratings: 0, favorites: 0 });
  const [onboardingDone, setOnboardingDone] = useState<boolean | null>(null);
  const [tonightRecs, setTonightRecs] = useState<RecommendationRecord | null>(null);
  const [hiddenGemRecs, setHiddenGemRecs] = useState<RecommendationRecord | null>(null);
  const [surpriseRecs, setSurpriseRecs] = useState<RecommendationRecord | null>(null);
  const [watchMode, setWatchMode] = useState<WatchMode>("episode");
  const [tonightError, setTonightError] = useState(false);
  const tonightRequest = useRef(0);
  const [airing, setAiring] = useState<Record<number, AiringInfo>>({});
  const [thisWeek, setThisWeek] = useState<Array<{ anime: AnimeSummary; info: AiringInfo }>>([]);
  const [loadingTonight, setLoadingTonight] = useState(false);
  const [selectedMinutes, setSelectedMinutes] = useState<number | null>(null);
  const [trending, setTrending] = useState<AnimeSummary[]>([]);
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroEpoch, setHeroEpoch] = useState(0);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [forYou, setForYou] = useState<AnimeSummary[]>([]);
  const [forYouReasons, setForYouReasons] = useState<Record<number, string>>({});
  const [forYouKicker, setForYouKicker] = useState("From your library");
  const [forYouEmpty, setForYouEmpty] = useState<"no-taste" | "no-matches" | null>(null);
  const [forYouLoading, setForYouLoading] = useState(true);
  const forYouExcludedRef = useRef<Set<number>>(new Set());
  const poolLenRef = useRef(0);

  const featuredPool = useMemo(
    () => trending.slice(0, FEATURED_POOL_SIZE),
    [trending],
  );
  poolLenRef.current = featuredPool.length;
  const hero =
    featuredPool.length > 0
      ? featuredPool[heroIndex % featuredPool.length] ?? null
      : null;

  useEffect(() => {
    void (async () => {
      const [library, settings, favs, trend] = await Promise.all([
        persistence.getLibrary(),
        persistence.getSettings(),
        db.favoriteAnime.toArray(),
        animeCatalogService.getTrending(18).catch(() => [] as AnimeSummary[]),
      ]);
      const ratings = await persistence.getTasteSignals();
      setCounts({
        library: library.length,
        ratings: ratings.length,
        favorites: favs.length,
      });
      setOnboardingDone(settings.onboardingCompleted);
      setTrending(trend);
      setHeroIndex(0);
      setCatalogLoading(false);

      // "This week" rail: next episodes of anything on the watching /
      // plan-to-watch list airing within the next 7 days.
      const airingIds = library
        .filter((e) => e.status === "watching" || e.status === "plan_to_watch")
        .map((e) => e.anilistId);
      if (airingIds.length > 0) {
        const airingMap = await animeCatalogService.getAiringFor(airingIds);
        setAiring(Object.fromEntries(airingMap));
        const soon = [...airingMap.entries()]
          .filter(([, a]) => a.airingAt <= Date.now() + AIRING_WEEK_MS)
          .sort((x, y) => x[1].airingAt - y[1].airingAt)
          .slice(0, 12);
        const week: Array<{ anime: AnimeSummary; info: AiringInfo }> = [];
        for (const [id, info] of soon) {
          const anime = await animeCatalogService.getAnime(id).catch(() => null);
          if (anime) week.push({ anime, info });
        }
        setThisWeek(week);
      }
    })();
  }, []);

  async function loadForYou(excludeIds?: Set<number>) {
    setForYouLoading(true);
    try {
      const result = await recommendationService.forYou(12, excludeIds ? { excludeIds } : undefined);
      setForYou(result.items);
      setForYouReasons(result.reasons);
      setForYouKicker(result.kicker);
      setForYouEmpty(result.empty ?? null);
      return result;
    } catch {
      setForYouEmpty("no-matches");
      return null;
    } finally {
      setForYouLoading(false);
    }
  }

  useEffect(() => {
    void loadForYou();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Refresh: cycle to the next-best titles; wrap around when the pool runs out. */
  async function refreshForYou() {
    const excluded = forYouExcludedRef.current;
    for (const a of forYou) excluded.add(a.anilistId);
    const result = await loadForYou(excluded);
    if (result && result.items.length === 0 && excluded.size > 0) {
      excluded.clear();
      await loadForYou();
    }
  }

  async function forYouFeedback(anilistId: number, kind: "like" | "not_for_me") {
    await recommendationService.recordFeedback(anilistId, kind);
    if (kind === "not_for_me") {
      forYouExcludedRef.current.add(anilistId);
      setForYou((items) => items.filter((a) => a.anilistId !== anilistId));
      undoToast("Hidden from recommendations", async () => {
        await persistence.unhideAnime(anilistId);
        forYouExcludedRef.current.delete(anilistId);
      });
    }
  }

  useEffect(() => {
    if (featuredPool.length < 2) return;
    if (typeof window === "undefined") return;

    let timer: number | undefined;

    const clear = () => {
      if (timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
    };

    const tick = () => {
      const n = poolLenRef.current;
      if (n < 2) return;
      setHeroIndex((i) => (i + 1) % n);
    };

    const start = () => {
      clear();
      timer = window.setInterval(tick, FEATURED_ROTATE_MS);
    };

    const onVisibility = () => {
      if (document.hidden) clear();
      else start();
    };

    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clear();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [featuredPool.length, heroEpoch]);

  /** Manual hero pick (dots or swipe) — also restarts the auto-rotate timer. */
  function selectHero(i: number) {
    setHeroIndex(i);
    setHeroEpoch((e) => e + 1);
  }

  async function loadTonight(minutes: number, mode = watchMode) {
    const request = ++tonightRequest.current;
    setSelectedMinutes(minutes);
    setTonightRecs(null);
    setTonightError(false);
    setLoadingTonight(true);
    try {
      const rec = await recommendationService.recommend({
        query: minutes < 9999 ? "Tonight" : "Something binge-worthy",
        context: "tonight",
        requireCrunchyroll: false,
        localOnly: minutes < 9999,
        candidateLimit: 50,
        watchMode: mode,
        timeBudgetMinutes: minutes,
      });
      if (request === tonightRequest.current) setTonightRecs(rec);
    } catch {
      if (request === tonightRequest.current) setTonightError(true);
    } finally {
      if (request === tonightRequest.current) setLoadingTonight(false);
    }
  }

  async function loadHiddenGem() {
    try {
      const rec = await recommendationService.recommend({
        query: "Hidden gem: high quality but not too popular",
        context: "hidden-gem",
      });
      setHiddenGemRecs(rec);
    } catch {
      /* optional */
    }
  }

  async function loadSurprise() {
    try {
      const rec = await recommendationService.recommend({
        query: "Surprise me with something outside my usual taste",
        context: "surprise",
      });
      setSurpriseRecs(rec);
    } catch {
      /* optional */
    }
  }

  async function recordFeedback(
    anilistId: number,
    feedback: "like" | "dislike" | "already_seen" | "not_for_me",
  ) {
    await recommendationService.recordFeedback(anilistId, feedback);
  }

  return (
    <div className="pb-8">
      {catalogLoading ? (
        <HeroSkeleton />
      ) : hero ? (
        <FeaturedHero
          key={hero.anilistId}
          anime={hero}
          index={heroIndex % Math.max(featuredPool.length, 1)}
          total={featuredPool.length}
          onSelectIndex={selectHero}
        />
      ) : null}

      <ContinueWatching airing={airing} />
      {forYou[0] && (
        <Link to="/buddy"
          state={{ prefill: `Would I like ${forYou[0].title.english ?? forYou[0].title.romaji} based on my library? No spoilers.` }}
          className="mx-4 mt-5 flex items-center gap-3 rounded-2xl border border-indigo-400/25 bg-indigo-400/10 px-4 py-3">
          <MessageCircle className="h-5 w-5 shrink-0 text-indigo-300" />
          <span className="min-w-0">
            <span className="block text-xs font-semibold text-indigo-300">Ask Ren</span>
            <span className="line-clamp-2 text-sm">Would I like {forYou[0].title.english ?? forYou[0].title.romaji}?</span>
          </span>
        </Link>
      )}

      {(forYouEmpty !== "no-taste" || forYou.length > 0) && (
        <section className="mt-8">
          <SectionHeader
            title="For you"
            kicker={forYouKicker}
            href="/discover"
            action={
              forYou.length > 0 ? (
                <button
                  type="button"
                  aria-label="Refresh For you"
                  onClick={() => void refreshForYou()}
                  disabled={forYouLoading}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
                >
                  <RefreshCw className={forYouLoading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
                </button>
              ) : undefined
            }
          />
          {forYouLoading || forYou.length > 0 ? (
            <PosterRow
              items={forYou}
              loading={forYouLoading}
              size="lg"
              reasons={forYouReasons}
              onFeedback={(id, kind) => void forYouFeedback(id, kind)}
            />
          ) : (
            <p className="px-4 text-sm text-muted-foreground">
              Nothing ranked yet. Rate a title in Library or Discover.
            </p>
          )}
        </section>
      )}
      <div className="mx-auto max-w-md space-y-8 px-4 pt-6">
        {onboardingDone === false && !counts.library && !counts.ratings && (
          <section className="space-y-3 rounded-xl border border-border bg-card p-4">
            <h2 className="font-medium">Build your taste</h2>
            <p className="text-sm text-muted-foreground">
              Rate some anime, pick favorites, or just start talking — no questionnaire.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" variant="secondary">
                <Link to="/discover">Rate some anime</Link>
              </Button>
              <Button asChild size="sm" variant="secondary">
                <Link to="/buddy">Ask Ren</Link>
              </Button>
            </div>
          </section>
        )}

        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Moon className="h-4 w-4 text-primary" />
            <h2 className="font-medium">Tonight</h2>
          </div>
          <p className="text-sm text-muted-foreground">How much time do you have?</p>
          <div className="flex rounded-xl bg-muted p-1" role="group" aria-label="Watch goal">
            {(["episode", "finish"] as const).map((mode) => (
              <Button key={mode} variant={mode === watchMode ? "default" : "ghost"}
                aria-pressed={mode === watchMode} className="h-10 flex-1 px-2 text-xs"
                onClick={() => {
                  setWatchMode(mode);
                  if (selectedMinutes && selectedMinutes < 9999) void loadTonight(selectedMinutes, mode);
                }}>
                {mode === "episode" ? "One episode or film" : "Finish a title"}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {TONIGHT_OPTIONS.map((opt) => (
              <Button
                key={opt.label}
                variant={selectedMinutes === opt.minutes ? "default" : "outline"}
                size="sm"
                aria-pressed={selectedMinutes === opt.minutes}
                onClick={() => loadTonight(opt.minutes)}
              >
                {opt.label}
              </Button>
            ))}
          </div>
          <div aria-live="polite" className="text-sm text-muted-foreground">
            {loadingTonight && <p>Checking runtimes…</p>}
            {tonightError && <p>Couldn’t load the catalog. Tap a time to retry.</p>}
            {tonightRecs && !tonightRecs.items.length && <p>No matching picks here. Try another time or watch goal.</p>}
            {selectedMinutes === 9999 && <p>All night · no time or finish limit</p>}
          </div>
          {tonightRecs && <RecommendationCard key={tonightRecs.id} rec={tonightRecs} onFeedback={recordFeedback} />}
        </section>
      </div>
      {(catalogLoading || trending.length > 0) && <section className="mt-8">
        <SectionHeader title="Trending now" kicker="Live catalog" href="/discover" />
        <PosterRow
          items={trending.filter((a) => a.anilistId !== hero?.anilistId)}
          loading={catalogLoading}
          size="lg"
        />
      </section>}

      <div className="mx-auto max-w-md space-y-8 px-4 pt-6">
        <section className="grid grid-cols-2 gap-3">
          {[
            { icon: Camera, label: "Scan poster or screenshot", to: "/scan" },
            { icon: Dna, label: "Taste DNA", to: "/profile#taste" },
            { icon: UsersRound, label: "Characters", to: "/characters" },
            { icon: Sparkles, label: "Surprise Me", action: loadSurprise },
          ].map((item) => (
            <Button
              key={item.label}
              variant="outline"
              className="flex h-auto flex-col gap-1 py-3"
              asChild={!!item.to}
              onClick={item.action}
            >
              {item.to ? (
                <Link to={item.to}>
                  <item.icon className="h-5 w-5" />
                  <span className="whitespace-normal text-xs">{item.label}</span>
                </Link>
              ) : (
                <>
                  <item.icon className="h-5 w-5" />
                  <span className="whitespace-normal text-xs">{item.label}</span>
                </>
              )}
            </Button>
          ))}
        </section>

        {thisWeek.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-primary" />
              <h2 className="font-medium">This week</h2>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-2">
              {thisWeek.map(({ anime, info }) => (
                <button
                  key={anime.anilistId}
                  className="flex w-24 shrink-0 flex-col gap-1 text-left"
                  onClick={() => navigate(`/anime/${anime.anilistId}`)}
                >
                  {anime.coverImage ? (
                    <img src={anime.coverImage} alt="" className="h-32 w-24 rounded-md object-cover" loading="lazy" />
                  ) : (
                    <div className="h-32 w-24 rounded-md bg-muted" />
                  )}
                  <span className="text-[10px] font-medium text-primary">
                    Ep {info.episode} · {airingWeekdayLabel(info.airingAt)}
                  </span>
                  <span className="line-clamp-2 text-xs font-medium">{anime.title.english ?? anime.title.romaji}</span>
                </button>
              ))}
            </div>
          </section>
        )}



        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Gem className="h-4 w-4 text-primary" />
              <h2 className="font-medium">Hidden Gem</h2>
            </div>
            <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={loadHiddenGem}>
              {hiddenGemRecs ? "Refresh" : "Find one"}
            </Button>
          </div>
          {hiddenGemRecs ? (
            <RecommendationCard rec={hiddenGemRecs} onFeedback={recordFeedback} />
          ) : (
            <p className="text-sm text-muted-foreground">Discover great anime that flew under the radar.</p>
          )}
        </section>

        {surpriseRecs && (
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              <h2 className="font-medium">Surprise Me</h2>
            </div>
            <RecommendationCard rec={surpriseRecs} onFeedback={recordFeedback} />
          </section>
        )}

        <section className="grid grid-cols-3 gap-3 text-center">
          {[
            { label: "Library", value: counts.library, to: "/library" },
            { label: "Taste signals", value: counts.ratings, to: "/profile#taste" },
            { label: "Favorites", value: counts.favorites, to: "/profile" },
          ].map((s) => (
            <Button
              key={s.label}
              variant="outline"
              className="flex h-auto flex-col gap-1 py-3"
              asChild={!!s.to}
            >
              {s.to ? (
                <Link to={s.to}>
                  <div className="text-xl font-semibold">{s.value}</div>
                  <div className="text-xs text-muted-foreground">{s.label}</div>
                </Link>
              ) : (
                <>
                  <div className="text-xl font-semibold">{s.value}</div>
                  <div className="text-xs text-muted-foreground">{s.label}</div>
                </>
              )}
            </Button>
          ))}
        </section>
        <AppVersionFooter />
      </div>
    </div>
  );
}
