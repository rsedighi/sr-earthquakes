-- Felt reports: store shaking strength as data (it used to live only in the
-- auto-written comment text) and support community moderation.

ALTER TABLE comments ADD COLUMN intensity INTEGER;                 -- 1 not felt … 6 very strong
ALTER TABLE comments ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0; -- 1 = removed from public view

-- One row per person per comment, so a single visitor cannot hide a comment.
CREATE TABLE IF NOT EXISTS comment_flags (
  comment_id TEXT    NOT NULL,
  ip_hash    TEXT    NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (comment_id, ip_hash)
);

-- Recover the strength of earlier reports from the text the form wrote.
UPDATE comments SET intensity = CASE
  WHEN content LIKE 'I felt this earthquake - not felt shaking.%'    THEN 1
  WHEN content LIKE 'I felt this earthquake - weak shaking.%'        THEN 2
  WHEN content LIKE 'I felt this earthquake - light shaking.%'       THEN 3
  WHEN content LIKE 'I felt this earthquake - moderate shaking.%'    THEN 4
  WHEN content LIKE 'I felt this earthquake - strong shaking.%'      THEN 5
  WHEN content LIKE 'I felt this earthquake - very strong shaking.%' THEN 6
END
WHERE content LIKE 'I felt this earthquake - %';

-- "Not felt" reports were saved as felt.
UPDATE comments SET felt_it = 0 WHERE intensity = 1;
