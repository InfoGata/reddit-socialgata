import { describe, expect, it } from "vitest";
import {
  GalleryItem,
  MediaMetadataEntry,
  embedMedia,
  galleryImages,
} from "../media";

/**
 * Fixtures mirror the shapes measured on a real thread
 * (r/nbacirclejerk/comments/1vmn4ay): a Reddit-hosted image referenced as a
 * bare preview link, a Reddit-hosted gif, and a giphy pick that arrives with
 * `status: "invalid"` and no urls at all.
 */

/** Signed preview urls only work with their query string byte-for-byte intact. */
const SIGNED =
  "https://preview.redd.it/fz9n29scvzih1.jpeg?width=960&format=pjpg&auto=webp&s=abc123def456";
const SIGNED_FULL =
  "https://preview.redd.it/fz9n29scvzih1.jpeg?width=1170&format=pjpg&auto=webp&s=fullsig789";

const imageEntry: MediaMetadataEntry = {
  status: "valid",
  e: "Image",
  m: "image/jpeg",
  id: "fz9n29scvzih1",
  p: [108, 216, 320, 640, 960].map((x) => ({
    u:
      x === 960
        ? SIGNED
        : `https://preview.redd.it/fz9n29scvzih1.jpeg?width=${x}&crop=smart&auto=webp&s=s${x}`,
    x,
    y: x * 2,
  })),
  s: { u: SIGNED_FULL, x: 1170, y: 1471 },
};

const gifEntry: MediaMetadataEntry = {
  status: "valid",
  e: "AnimatedImage",
  m: "image/gif",
  id: "7g8gd4ylwzih1",
  // Only a small still frame — must never be used as the inline source.
  p: [
    { u: "https://preview.redd.it/7g8gd4ylwzih1.gif?width=108&s=x", x: 108, y: 108 },
    { u: "https://preview.redd.it/7g8gd4ylwzih1.gif?width=216&s=y", x: 216, y: 216 },
  ],
  s: {
    gif: "https://i.redd.it/7g8gd4ylwzih1.gif",
    mp4: "https://preview.redd.it/7g8gd4ylwzih1.gif?format=mp4&s=mp4sig",
    x: 220,
    y: 220,
  },
};

const anchor = (href: string) => `<div class="md"><p><a href="${href}">${href}</a></p>\n</div>`;

const parse = (html: string | undefined) =>
  new DOMParser().parseFromString(html ?? "", "text/html");

const img = (html: string | undefined) => parse(html).querySelector("img");

describe("embedMedia", () => {
  it("leaves a body with no media_metadata exactly as it was", () => {
    const html = "<div class=\"md\"><p>just words</p></div>";
    // Identity, not just equality: proves the no-media fast path never parses.
    expect(embedMedia(html, "just words", undefined)).toBe(html);
    expect(embedMedia(html, "just words", {})).toBe(html);
  });

  it("replaces a reddit image link with the 960px preview", () => {
    const result = embedMedia(anchor(SIGNED_FULL), SIGNED_FULL, {
      fz9n29scvzih1: imageEntry,
    });
    const el = img(result)!;
    expect(el.getAttribute("src")).toBe(SIGNED);
    expect(el.getAttribute("data-sg-media")).toBe("image");
    expect(el.getAttribute("data-sg-full")).toBe(SIGNED_FULL);
    expect(el.getAttribute("width")).toBe("960");
    expect(el.getAttribute("height")).toBe("1920");
    expect(parse(result).querySelector("a")).toBeNull();
  });

  it("keeps the signed query string byte-for-byte", () => {
    const result = embedMedia(anchor(SIGNED_FULL), SIGNED_FULL, {
      fz9n29scvzih1: imageEntry,
    });
    // A mangled signature is a 403 from reddit, so this is the load-bearing one.
    expect(img(result)!.getAttribute("src")).toBe(SIGNED);
    expect(img(result)!.getAttribute("data-sg-full")).toBe(SIGNED_FULL);
  });

  it("uses the gif itself for an animated image, never the still preview", () => {
    const href = "https://i.redd.it/7g8gd4ylwzih1.gif";
    const result = embedMedia(anchor(href), href, { "7g8gd4ylwzih1": gifEntry });
    const el = img(result)!;
    expect(el.getAttribute("src")).toBe(href);
    expect(el.getAttribute("data-sg-media")).toBe("gif");
    expect(el.getAttribute("data-sg-mp4")).toBe(gifEntry.s!.mp4);
    expect(el.getAttribute("src")).not.toContain("width=108");
    expect(el.getAttribute("src")).not.toContain("width=216");
  });

  it("derives a giphy embed from the key, preferring webp over the gif", () => {
    const href = "https://giphy.com/gifs/3o7aTrs458Hl05XONy";
    const result = embedMedia(anchor(href), "![gif](giphy|3o7aTrs458Hl05XONy)", {
      "giphy|3o7aTrs458Hl05XONy": { status: "invalid" },
    });
    const el = img(result)!;
    // The gif rendition is ~6x the bytes of the webp for the same animation.
    expect(el.getAttribute("src")).toBe(
      "https://i.giphy.com/media/3o7aTrs458Hl05XONy/giphy.webp"
    );
    expect(el.getAttribute("data-sg-fallback")).toBe(
      "https://i.giphy.com/media/3o7aTrs458Hl05XONy/giphy.gif"
    );
    // The host falls back to this when neither rendition loads.
    expect(el.getAttribute("data-sg-link")).toBe(href);
  });

  it("refuses to build a url from a giphy id that isn't alphanumeric", () => {
    const href = "https://giphy.com/gifs/abc";
    const html = anchor(href);
    expect(
      embedMedia(html, "![gif](giphy|../../evil)", {
        "giphy|../../evil": { status: "invalid" },
      })
    ).toBe(html);
  });

  it("preserves prose sharing the paragraph with the media", () => {
    const html = `<div class="md"><p>lol this is exactly it <a href="${SIGNED_FULL}">${SIGNED_FULL}</a></p>\n</div>`;
    const doc = parse(embedMedia(html, `lol this is exactly it ${SIGNED_FULL}`, {
      fz9n29scvzih1: imageEntry,
    }));
    const p = doc.querySelector("p")!;
    expect(p.textContent).toContain("lol this is exactly it");
    expect(p.querySelector("img")).not.toBeNull();
  });

  it("embeds two entries into their own anchors", () => {
    const html =
      `<div class="md"><p><a href="${SIGNED_FULL}">a</a></p>` +
      `<p><a href="https://i.redd.it/7g8gd4ylwzih1.gif">b</a></p></div>`;
    const doc = parse(
      embedMedia(html, `${SIGNED_FULL}\n\nhttps://i.redd.it/7g8gd4ylwzih1.gif`, {
        fz9n29scvzih1: imageEntry,
        "7g8gd4ylwzih1": gifEntry,
      })
    );
    const srcs = Array.from(doc.querySelectorAll("img")).map((i) =>
      i.getAttribute("src")
    );
    expect(srcs).toEqual([SIGNED, "https://i.redd.it/7g8gd4ylwzih1.gif"]);
  });

  it("ignores an entry that isn't valid", () => {
    const html = anchor(SIGNED_FULL);
    expect(
      embedMedia(html, SIGNED_FULL, {
        fz9n29scvzih1: { status: "failed", e: "Image" },
      })
    ).toBe(html);
  });

  it("does not append stale media to a removed comment", () => {
    // A removed comment keeps its media_metadata but loses the body reference.
    const html = "<div class=\"md\"><p>[removed]</p></div>";
    expect(embedMedia(html, "[removed]", { fz9n29scvzih1: imageEntry })).toBe(html);
  });

  it("appends the ![img](id) markdown form, which renders no anchor", () => {
    const html = "<div class=\"md\"><p>look</p></div>";
    const doc = parse(
      embedMedia(html, "look\n\n![img](fz9n29scvzih1)", { fz9n29scvzih1: imageEntry })
    );
    expect(doc.querySelector("div.md > p:last-child img")?.getAttribute("src")).toBe(
      SIGNED
    );
  });

  it("cannot be broken out of by a url containing markup", () => {
    const evil = 'https://preview.redd.it/x.jpeg?s="><script>alert(1)</script>';
    const result = embedMedia(anchor("https://preview.redd.it/evilmedia123.jpeg"), "x", {
      evilmedia123: {
        status: "valid",
        e: "Image",
        id: "evilmedia123",
        s: { u: evil, x: 10, y: 10 },
      },
    });
    // Attribute serialization escapes `"` and `&` but not `<`, so the angle
    // brackets survive as literal text *inside* the attribute. What matters is
    // that they can't escape it: re-parsing yields the same attribute value and
    // no element ever comes into being.
    const doc = parse(result);
    expect(doc.querySelector("script")).toBeNull();
    expect(doc.querySelectorAll("img")).toHaveLength(1);
    expect(doc.querySelector("img")!.getAttribute("src")).toBe(evil);
  });
});

/**
 * Links and metadata as measured on r/whennews/comments/1yjp3uv (comments) and
 * post 1yjqt44 (a text post).
 */
describe("embedMedia videos", () => {
  const ID = "ljd2bxhs5a7i1";
  const PLAYER = `https://reddit.com/link/19u1txkqihnhg/video/${ID}/player`;
  const DERIVED = `https://v.redd.it/${ID}/HLSPlaylist.m3u8`;
  const SIGNED_HLS = `https://v.redd.it/link/1yjqt44/asset/${ID}/HLSPlaylist.m3u8?a=1799747749%2CMjY5%3D%3D&v=1&f=sd`;

  const link = (html: string | undefined) => parse(html).querySelector("a")!;

  const videoEntry: MediaMetadataEntry = {
    status: "valid",
    e: "RedditVideo",
    id: ID,
    hlsUrl: SIGNED_HLS,
    x: 1080,
    y: 1920,
  };

  it("derives the stream from the link when a comment has no metadata", () => {
    const a = link(embedMedia(anchor(PLAYER), PLAYER, undefined));
    expect(a.getAttribute("data-sg-media")).toBe("video");
    expect(a.getAttribute("data-sg-src")).toBe(DERIVED);
    expect(a.hasAttribute("data-sg-fallback")).toBe(false);
    // Still an ordinary link, for a host that doesn't know the marker.
    expect(a.getAttribute("href")).toBe(PLAYER);
    expect(a.textContent).toBe(PLAYER);
  });

  it("prefers a text post's signed url and takes its dimensions", () => {
    const a = link(embedMedia(anchor(PLAYER), PLAYER, { [ID]: videoEntry }));
    expect(a.getAttribute("data-sg-src")).toBe(SIGNED_HLS);
    expect(a.getAttribute("data-sg-fallback")).toBe(DERIVED);
    expect(a.getAttribute("data-sg-width")).toBe("1080");
    expect(a.getAttribute("data-sg-height")).toBe("1920");
  });

  it("marks every video and leaves the prose and other links alone", () => {
    const second = PLAYER.replace(ID, "7w3vm4ip9a7i1");
    const result = parse(
      embedMedia(
        `<div class="md"><p>one <a href="${PLAYER}">a</a> two <a href="${second}">b</a> <a href="https://example.com/">c</a></p></div>`,
        "",
        undefined
      )
    );
    expect(result.querySelectorAll('a[data-sg-media="video"]')).toHaveLength(2);
    expect(result.querySelector("p")?.textContent).toBe("one a two b c");
  });

  it("embeds an image and a video from the same body", () => {
    const result = parse(
      embedMedia(anchor(SIGNED_FULL) + anchor(PLAYER), "", {
        fz9n29scvzih1: imageEntry,
        [ID]: videoEntry,
      })
    );
    expect(result.querySelector("img")?.getAttribute("src")).toBe(SIGNED);
    expect(result.querySelector("a")?.getAttribute("data-sg-src")).toBe(SIGNED_HLS);
  });

  it("leaves a video that isn't ready as a plain link", () => {
    const html = anchor(PLAYER);
    expect(
      embedMedia(html, PLAYER, { [ID]: { status: "unprocessed" } })
    ).toBe(html);
  });

  it.each([
    ["another site", `https://example.com/link/abc/video/${ID}/player`],
    ["a lookalike host", `https://notreddit.com/link/abc/video/${ID}/player`],
    ["a path that only contains it", `https://reddit.com/r/x/link/abc/video/${ID}/player`],
  ])("ignores %s", (_, href) => {
    const html = anchor(href);
    expect(embedMedia(html, href, undefined)).toBe(html);
  });

  it("accepts www and a trailing slash", () => {
    const href = `https://www.reddit.com/link/abc/video/${ID}/player/`;
    const a = link(embedMedia(anchor(href), href, undefined));
    expect(a.getAttribute("data-sg-src")).toBe(DERIVED);
  });
});

/**
 * Gallery fixtures mirror r/bald posts measured live: `gallery_data.items`
 * carries the display order and optional captions, `media_metadata` is a map
 * whose key order does not match, and a failed upload sits in it as
 * `status: "unprocessed"` with no urls at all.
 */
const galleryEntry = (id: string): MediaMetadataEntry => ({
  status: "valid",
  e: "Image",
  m: "image/jpg",
  id,
  p: [108, 320, 640, 960].map((x) => ({
    u: `https://preview.redd.it/${id}.jpg?width=${x}&crop=smart&auto=webp&s=s${x}`,
    x,
    y: x,
  })),
  s: { u: `https://preview.redd.it/${id}.jpg?width=2022&format=pjpg&s=full${id}`, x: 2022, y: 2022 },
});

const items = (...ids: string[]): GalleryItem[] =>
  ids.map((media_id, i) => ({ media_id, id: 666522894 + i }));

describe("galleryImages", () => {
  it("returns every image, in gallery_data order rather than map order", () => {
    // The map is deliberately built back-to-front.
    const metadata = {
      cccccccccccc1: galleryEntry("cccccccccccc1"),
      bbbbbbbbbbbb1: galleryEntry("bbbbbbbbbbbb1"),
      aaaaaaaaaaaa1: galleryEntry("aaaaaaaaaaaa1"),
    };
    const images = galleryImages(
      items("aaaaaaaaaaaa1", "bbbbbbbbbbbb1", "cccccccccccc1"),
      metadata
    );

    expect(images.map((i) => i.url)).toEqual([
      "https://preview.redd.it/aaaaaaaaaaaa1.jpg?width=960&crop=smart&auto=webp&s=s960",
      "https://preview.redd.it/bbbbbbbbbbbb1.jpg?width=960&crop=smart&auto=webp&s=s960",
      "https://preview.redd.it/cccccccccccc1.jpg?width=960&crop=smart&auto=webp&s=s960",
    ]);
  });

  it("keeps the signed query string byte-for-byte and carries dimensions", () => {
    const [image] = galleryImages(items("aaaaaaaaaaaa1"), {
      aaaaaaaaaaaa1: galleryEntry("aaaaaaaaaaaa1"),
    });

    expect(image.url).toContain("&s=s960");
    expect(image.fullUrl).toBe(
      "https://preview.redd.it/aaaaaaaaaaaa1.jpg?width=2022&format=pjpg&s=fullaaaaaaaaaaaa1"
    );
    expect(image.width).toBe(960);
    expect(image.height).toBe(960);
  });

  it("decodes the html-escaped ampersands the live api sends without raw_json", () => {
    const entry = galleryEntry("aaaaaaaaaaaa1");
    entry.p = [
      {
        u: "https://preview.redd.it/aaaaaaaaaaaa1.jpg?width=960&amp;auto=webp&amp;s=sig",
        x: 960,
        y: 960,
      },
    ];
    const [image] = galleryImages(items("aaaaaaaaaaaa1"), { aaaaaaaaaaaa1: entry });

    expect(image.url).toBe(
      "https://preview.redd.it/aaaaaaaaaaaa1.jpg?width=960&auto=webp&s=sig"
    );
  });

  it("skips an unprocessed item without disturbing the ones around it", () => {
    const images = galleryImages(
      items("aaaaaaaaaaaa1", "deadbeefdead1", "cccccccccccc1"),
      {
        aaaaaaaaaaaa1: galleryEntry("aaaaaaaaaaaa1"),
        deadbeefdead1: { status: "unprocessed" },
        cccccccccccc1: galleryEntry("cccccccccccc1"),
      }
    );

    expect(images).toHaveLength(2);
    expect(images[0].url).toContain("aaaaaaaaaaaa1");
    expect(images[1].url).toContain("cccccccccccc1");
  });

  it("keeps a real caption and drops the empty string reddit sends otherwise", () => {
    const metadata = {
      aaaaaaaaaaaa1: galleryEntry("aaaaaaaaaaaa1"),
      cccccccccccc1: galleryEntry("cccccccccccc1"),
    };
    const images = galleryImages(
      [
        { media_id: "aaaaaaaaaaaa1", id: 1, caption: "before" },
        { media_id: "cccccccccccc1", id: 2, caption: "" },
      ],
      metadata
    );

    expect(images[0].caption).toBe("before");
    expect(images[1].caption).toBeUndefined();
  });

  it("takes an outbound_url as the image's link, ignoring a non-url", () => {
    const metadata = {
      aaaaaaaaaaaa1: galleryEntry("aaaaaaaaaaaa1"),
      cccccccccccc1: galleryEntry("cccccccccccc1"),
    };
    const images = galleryImages(
      [
        { media_id: "aaaaaaaaaaaa1", id: 1, outbound_url: "https://example.com/buy" },
        { media_id: "cccccccccccc1", id: 2, outbound_url: "javascript:alert(1)" },
      ],
      metadata
    );

    expect(images[0].linkUrl).toBe("https://example.com/buy");
    expect(images[1].linkUrl).toBeUndefined();
  });

  it("uses the gif for an animated item, never its still preview frame", () => {
    const [image] = galleryImages(items("7g8gd4ylwzih1"), {
      "7g8gd4ylwzih1": gifEntry,
    });

    expect(image.url).toBe("https://i.redd.it/7g8gd4ylwzih1.gif");
  });

  it("returns nothing when the gallery's images have been deleted", () => {
    // is_gallery stays true on a post whose media is gone, so the data is what
    // has to be gated on.
    expect(galleryImages(undefined, {})).toEqual([]);
    expect(galleryImages([], {})).toEqual([]);
    expect(galleryImages(items("aaaaaaaaaaaa1"), undefined)).toEqual([]);
    expect(galleryImages(items("missingfromap1"), {})).toEqual([]);
  });
});
