import { describe, expect, it } from "vitest";
import { ListingChildSubreddit, subredditToCommunity } from "../lib/subreddit";

const BASE = "https://www.reddit.com";

/** Trimmed from a real `/subreddits/search.json` child. */
const subreddit = (
  overrides: Partial<ListingChildSubreddit["data"]> = {}
): ListingChildSubreddit["data"] => ({
  display_name: "example",
  public_description: "An example subreddit",
  subscribers: 1234,
  url: "/r/example/",
  title: "Example",
  over18: false,
  community_icon: "",
  icon_img: "https://example.com/icon.png",
  ...overrides,
});

describe("subredditToCommunity", () => {
  it("flags an adult subreddit from Reddit's `over18` field", () => {
    expect(subredditToCommunity(subreddit({ over18: true }), BASE).nsfw).toBe(
      true
    );
  });

  it("leaves other subreddits unflagged", () => {
    expect(subredditToCommunity(subreddit(), BASE).nsfw).toBeUndefined();
    expect(
      subredditToCommunity(subreddit({ over18: undefined }), BASE).nsfw
    ).toBeUndefined();
  });

  it("does not read the post-style `over_18` spelling", () => {
    // Subreddits never send `over_18`; if the mapper read it, every adult
    // subreddit would come through unflagged, which is the bug this guards.
    const raw = { ...subreddit({ over18: true }), over_18: false };
    expect(subredditToCommunity(raw, BASE).nsfw).toBe(true);
  });

  it("maps the rest of the listing", () => {
    expect(subredditToCommunity(subreddit(), BASE)).toEqual({
      apiId: "example",
      name: "example",
      description: "An example subreddit",
      originalUrl: "https://www.reddit.com/r/example/",
      nsfw: undefined,
      iconUrl: "https://example.com/icon.png",
      memberCount: 1234,
    });
  });
});
