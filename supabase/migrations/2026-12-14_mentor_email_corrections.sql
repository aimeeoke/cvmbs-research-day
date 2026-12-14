-- Email corrections identified during mail-merge validation on 14 Dec 2026.
-- Each person had an "obvious-looking" email in our data that bounced or
-- didn't match their actual CSU directory address. Correct values below are
-- from the user. Updates both the faculty roster (so the auto-link trigger
-- fires on the right email at signup) AND any submission_authors rows that
-- had captured the wrong email.
--
-- Match is case-insensitive on read, exact-case on write — preserves the
-- casing the directory uses (e.g. "KHall.Wilke", "J.Bleedorn"). SMTP
-- local-part isn't case-sensitive in practice but we keep the user's casing
-- for display.

-- 1. Rick McCosh → richard.mccosh@colostate.edu
UPDATE faculty SET email = 'richard.mccosh@colostate.edu'
  WHERE LOWER(email) = 'rick.mccosh@colostate.edu';
UPDATE submission_authors SET email = 'richard.mccosh@colostate.edu'
  WHERE LOWER(email) = 'rick.mccosh@colostate.edu';

-- 2. Kelly Hall → KHall.Wilke@colostate.edu
UPDATE faculty SET email = 'KHall.Wilke@colostate.edu'
  WHERE LOWER(email) = 'kelly.hall@colostate.edu';
UPDATE submission_authors SET email = 'KHall.Wilke@colostate.edu'
  WHERE LOWER(email) = 'kelly.hall@colostate.edu';

-- 3. Sean Boland → Sean.Boland@rams.colostate.edu (student domain, not in faculty roster)
UPDATE submission_authors SET email = 'Sean.Boland@rams.colostate.edu'
  WHERE LOWER(email) = 'sean.boland@colostate.edu';

-- 4. Marlis Rezende → Marlis.De_Rezende@colostate.edu
UPDATE faculty SET email = 'Marlis.De_Rezende@colostate.edu'
  WHERE LOWER(email) = 'marlis.rezende@colostate.edu';
UPDATE submission_authors SET email = 'Marlis.De_Rezende@colostate.edu'
  WHERE LOWER(email) = 'marlis.rezende@colostate.edu';

-- 5. Jason Bleedorn → J.Bleedorn@colostate.edu
UPDATE faculty SET email = 'J.Bleedorn@colostate.edu'
  WHERE LOWER(email) = 'jason.bleedorn@colostate.edu';
UPDATE submission_authors SET email = 'J.Bleedorn@colostate.edu'
  WHERE LOWER(email) = 'jason.bleedorn@colostate.edu';
