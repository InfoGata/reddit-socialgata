/** A subreddit, as `/subreddits/search` and `/subreddits/popular` list it */
export interface ListingChildSubreddit {
  kind: "t5";
  data: {
    display_name: string;
    public_description: string;
    subscribers: number;
    url: string;
    title: string;
    /**
     * Subreddits spell it without the underscore. Posts (`t3`) and a user's
     * profile subreddit use `over_18`, which is easy to copy here by mistake:
     * reading that name leaves every adult subreddit unflagged.
     */
    over18?: boolean;
    /** Styled icon; often "" for subreddits that only have `icon_img` */
    community_icon?: string;
    icon_img?: string;
  };
}

export const subredditToCommunity = (
  sr: ListingChildSubreddit["data"],
  publicBase: string
): Community => ({
  apiId: sr.display_name,
  name: sr.display_name,
  description: sr.public_description || undefined,
  originalUrl: `${publicBase}${sr.url}`,
  nsfw: sr.over18 || undefined,
  iconUrl: sr.community_icon || sr.icon_img || undefined,
  memberCount: sr.subscribers ?? undefined,
});
