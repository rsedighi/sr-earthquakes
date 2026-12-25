// Keeps abusive posts off the site before anyone sees them. App Review requires a filter like this.
// It only catches the unmistakable cases, because people swear when the ground shakes.
// Everything else is left to reports (src/lib/moderation.ts).

const LOOKALIKES: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };

const BLOCKED = [
  // Slurs
  /\bn+i+g+(?:e+r+|a+)s*\b/, /\bf+a+g+(?:g+o+t+)?s*\b/, /\bk+i+k+e+s*\b/, /\bs+p+i+c+s*\b/, /\bc+h+i+n+k+s*\b/,
  /\bg+o+o+k+s*\b/, /\bw+e+t+b+a+c+k+s*\b/, /\bt+r+a+n+n+(?:y+|i+e+s+)\b/, /\br+e+t+a+r+d+(?:s+|e+d+)?\b/,
  // Threats and telling people to hurt themselves
  /\bk+y+s+\b/, /\bkill (?:your ?self|yourselves)\b/, /\b(?:i ?ll|i will|i m going to|im going to|gonna) (?:kill|shoot|stab|rape) (?:you|u|them|him|her)\b/,
  // Sexual content
  /\bp+o+r+n+(?:o+|h+u+b+)?\b/, /\bc+u+n+t+s*\b/, /\b(?:blow|hand) ?jobs?\b/, /\bdick pics?\b/, /\bsend nudes\b/, /\bonlyfans\b/, /\bchild porn\b/,
];

const LINK = /(?:https?:\/\/|www\.)\S+/gi;
/** Where a link is useful after a quake. Any other link is almost always spam. */
const TRUSTED_LINK = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:baytremor\.com|usgs\.gov|ca\.gov|ready\.gov|shakealert\.org)(?=[/?#:]|$)/i;

function normalize(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/(?<=[a-z])[013457@$!](?=[a-z])/g, (c) => LOOKALIKES[c])
    .replace(/[^a-z0-9]+/g, ' ');
}

/** What to tell the poster when a post can't go up, or null when it's fine. */
export function rejectedPost(...fields: unknown[]): string | null {
  const text = fields.filter((field) => typeof field === 'string').join('\n');
  if (BLOCKED.some((pattern) => pattern.test(normalize(text)))) {
    return 'That post has language we don\'t allow. Please reword it and try again.';
  }
  if ((text.match(LINK) ?? []).some((link) => !TRUSTED_LINK.test(link))) {
    return 'Links aren\'t allowed in posts. Please remove it and try again.';
  }
  return null;
}
