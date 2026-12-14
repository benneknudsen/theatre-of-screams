/**
 * The one place that decides whether a player's role in a match is an
 * attacking one. The match flop score charges minutes without a goal
 * contribution only to attacking roles — forwards, wingers and attacking
 * midfielders — so this module is the whole of that judgement: no other
 * file pattern-matches a position label.
 *
 * The labels are the fixture feed's own `positionInfo` vocabulary, read off
 * the completed matches in the cache rather than guessed: "Centre Striker",
 * "Left/Centre Second Striker", "Right Winger",
 * "Left/Centre/Right Attacking Midfielder", "Forward", and their defensive
 * counterparts ("Centre Central Defender", "Left Full Back", "Wing Back",
 * "Defensive Midfielder", "Central Midfielder", "Goalkeeper"). The brief's
 * "Centre Forward" is the same family as the feed's "Forward".
 *
 * Anything unrecognised — an empty label, a missing one, or a word this
 * module does not know — is `unknown`, and unknown is never attacking:
 * a player we cannot place gets no minutes term rather than a guessed one.
 */

export type PlayerRoleCategory =
  | "attacking-midfielder"
  | "winger"
  | "striker"
  | "forward"
  | "non-offensive"
  | "unknown";

/** The label fields a match record can carry a role in, primary first. */
export interface RoleLabelSource {
  position?: unknown;
  positionInfo?: unknown;
  matchPosition?: unknown;
}

function labelText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Classify one descriptive position label. Defensive labels are recognised
 * before offensive ones so a back — "Left Full Back", "Centre/Right Wing
 * Back" — can never be read as a winger, and a plain or defensive
 * midfielder never as an attacking one.
 */
export function classifyPlayerRole(
  position: string | null | undefined | unknown,
): PlayerRoleCategory {
  const label = labelText(position).toLowerCase();
  if (!label) return "unknown";

  if (/\bgoalkeeper\b/.test(label)) return "non-offensive";
  if (/\bdefender\b/.test(label)) return "non-offensive";
  if (/\bfull\s+back\b/.test(label)) return "non-offensive";
  if (/\bwing\s+back\b/.test(label)) return "non-offensive";
  if (/\bdefensive\s+midfielder\b/.test(label)) return "non-offensive";

  if (/\battacking\s+midfielder\b/.test(label)) return "attacking-midfielder";
  if (/\bwinger\b/.test(label)) return "winger";
  if (/\bstriker\b/.test(label)) return "striker";
  if (/\bforward\b/.test(label)) return "forward";

  // A midfielder who is neither attacking nor defensive by label is a
  // known, non-attacking role: central midfielders are judged on events.
  if (/\bmidfielder\b/.test(label)) return "non-offensive";

  return "unknown";
}

/** True only for forwards, wingers and attacking midfielders. */
export function isOffensiveRole(
  position: string | null | undefined | unknown,
): boolean {
  const category = classifyPlayerRole(position);
  return (
    category === "attacking-midfielder" ||
    category === "winger" ||
    category === "striker" ||
    category === "forward"
  );
}

/**
 * The label that decides a match record's role, in the feed's own priority:
 * the lineup entry's `info.positionInfo` for this match first, then the
 * lineup entry's `matchPosition` when it carries a descriptive label (or
 * the code `F`, the one code that on its own names an attacking role),
 * then the joined squad row's `position`. The bare codes `G`/`D`/`M` do
 * not decide on their own — in the feed a winger is listed `M` and a
 * striker `D` often enough that the code alone would misjudge both — so
 * they only fall through to the descriptive label.
 */
export function roleLabelForPlayer(
  player: RoleLabelSource,
): string | undefined {
  const positionInfo = labelText(player.positionInfo);
  if (positionInfo) return positionInfo;

  const matchPosition = labelText(player.matchPosition);
  if (matchPosition.length > 1) return matchPosition;
  if (matchPosition.toUpperCase() === "F") return "Forward";

  return labelText(player.position) || matchPosition || undefined;
}

/** Whether this match record's role earns the no-contribution minutes term. */
export function isOffensivePlayer(player: RoleLabelSource): boolean {
  return isOffensiveRole(roleLabelForPlayer(player));
}
