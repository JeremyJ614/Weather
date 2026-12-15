import { EVERY_PAGE } from "./extras";

/** Link preview bots (chat apps, social networks, search): they get a teaser page, not the signup redirect. */
export const BOT_UA =
  /facebookexternalhit|Facebot|Twitterbot|Slackbot|Discordbot|WhatsApp|TelegramBot|LinkedInBot|Pinterest|Applebot|Googlebot|bingbot|redditbot|SkypeUriPreview|iMessage|Mastodon|vkShare/i;

/** A members' page as a teaser shows it, or null for a slug that isn't a page. */
export function teaserFor(slug: string) {
  const page = EVERY_PAGE.find((p) => p.slug === slug && !p.adminOnly);
  return page && page.slug ? page : null;
}
