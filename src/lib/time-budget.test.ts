import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { estimatedMinutes, fitsTimeBudget } from "./time-budget.ts";

describe("fitsTimeBudget", () => {
  it("fits a 12-episode series into 5 hours but not 2", () => {
    const show = { format: "TV", episodes: 12, duration: 24 };
    assert.equal(fitsTimeBudget(show, 300), true);
    assert.equal(fitsTimeBudget(show, 120), false);
  });

  it("treats movies according to their runtime", () => {
    const movie = { format: "MOVIE", episodes: 1, duration: 83 };
    assert.equal(estimatedMinutes(movie), 83);
    assert.equal(fitsTimeBudget(movie, 120), true);
    assert.equal(fitsTimeBudget(movie, 60), false);
  });

  it("never fits unknown episode counts into a finite budget", () => {
    assert.equal(fitsTimeBudget({ format: "TV", duration: 24 }, 999), false);
  });

  it("fits a One Piece marathon into nothing reasonable", () => {
    assert.equal(fitsTimeBudget({ format: "TV", episodes: 1100, duration: 24 }, 180), false);
  });
});

it("separates one episode from the full run at the exact boundary", () => {
  const show = { format: "TV", episodes: 12, duration: 25 };
  assert.equal(fitsTimeBudget(show, 25, "episode"), true);
  assert.equal(fitsTimeBudget(show, 24, "episode"), false);
  assert.equal(fitsTimeBudget(show, 25, "finish"), false);
  assert.equal(fitsTimeBudget(show, 300, "finish"), true);
});
it("never guesses missing durations or suggests finishing an ongoing series", () => {
  const show = { duration: 23, episodes: 12, status: "RELEASING" };
  assert.equal(fitsTimeBudget(show, 400, "finish"), false);
  assert.equal(fitsTimeBudget({ ...show, episodes: undefined }, 30, "episode"), true);
  assert.equal(fitsTimeBudget({ format: "MOVIE" }, 120, "episode"), false);
  assert.equal(fitsTimeBudget({ ...show, status: "NOT_YET_RELEASED" }, 30, "episode"), false);
});
