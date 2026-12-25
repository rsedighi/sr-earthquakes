-- Lets someone block a person: a hash of the random id the poster's phone or
-- browser made up. Never sent to anyone. Older posts have none, so blocking
-- one of those hides only that post.
ALTER TABLE comments ADD COLUMN poster TEXT;
