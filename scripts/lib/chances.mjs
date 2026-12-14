/**
 * Parser for the ranked player-stats feed's big-chance-missed rows.
 *
 * The entity identifier is `big_chance_missed` (singular): the plural label
 * answers 200 with no rows. Rows live under `stats.content`, not a
 * top-level `content` array (that shape belongs to the fixtures endpoint).
 * Each row is `{ owner, value }` where `value` is the player's missed
 * count and the owner names the player (`owner.name.display` in the live
 * feed; a flattened `owner.display` is accepted too).
 */

export const BIG_CHANCE_MISSED_ENTITY = "big_chance_missed";

function ownerDisplayName(owner) {
  if (!owner || typeof owner !== "object") return null;

  const display = owner.display ?? owner.name?.display;
  if (typeof display === "string" && display.trim() !== "") return display;

  const parts = [owner.first, owner.last, owner.name?.first, owner.name?.last]
    .filter((part) => typeof part === "string" && part.trim() !== "");
  return parts.length > 0 ? parts.join(" ") : null;
}

/**
 * Read the missed-chance rows out of a ranked-stats payload. Only
 * `payload.stats.content` is read: a payload carrying just a top-level
 * `content` (or nothing) yields no rows and a total of 0, so the page
 * drops the sentence instead of publishing a-fixture-shaped lie.
 * Feed order is preserved (the request sorts descending by value).
 */
export function parseBigChancesMissed(payload) {
  const content = payload?.stats?.content;
  if (!Array.isArray(content)) return { players: [], total: 0 };

  const players = [];
  for (const row of content) {
    const name = ownerDisplayName(row?.owner);
    if (!name) continue;
    const missed = Number(row?.value);
    players.push({ name, missed: Number.isFinite(missed) ? missed : 0 });
  }

  return {
    players,
    total: players.reduce((sum, player) => sum + player.missed, 0),
  };
}
