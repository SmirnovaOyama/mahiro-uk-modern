-- An icon for each project, a rounded square beside its name on the page.
-- Either an address under /media/ (uploaded from the editor), one under
-- /icons/ (shipped with the site), or empty, when the project has none.

ALTER TABLE projects ADD COLUMN icon TEXT NOT NULL DEFAULT '';

UPDATE projects SET icon = '/icons/hrt.png' WHERE links LIKE '%hrt.mahiro.uk%';

-- Oyama Journal, right after the HRT tracker (or at the end, if the tracker
-- is gone). The rows after it move down one: first to negative positions, so
-- no two rows share a position on the way, then back.
UPDATE projects SET position = -position - 1
    WHERE position > COALESCE((SELECT MIN(position) FROM projects WHERE links LIKE '%hrt.mahiro.uk%'), (SELECT MAX(position) FROM projects));
UPDATE projects SET position = -position WHERE position < 0;

INSERT INTO projects (position, name, rule, about, icon, links)
SELECT COALESCE((SELECT MIN(position) FROM projects WHERE links LIKE '%hrt.mahiro.uk%'), (SELECT MAX(position) FROM projects), -1) + 1,
    'Oyama Journal',
    'Your journal leaves your device only encrypted.',
    'A harm-reduction reference and dose journal for psychoactive substances, in English and Chinese.',
    '/icons/journal.webp',
    '[{"url":"https://journal.mahiro.uk","preview":null},{"url":"https://github.com/SmirnovaOyama/journal-mahiro-uk","preview":null}]'
WHERE NOT EXISTS (SELECT 1 FROM projects WHERE links LIKE '%journal.mahiro.uk%' OR links LIKE '%journal-mahiro-uk%');
