-- Parley and DeepSeek Harness leave the projects page. The rows after them
-- keep their order; positions only sort, so the gaps they leave do no harm.

DELETE FROM projects
    WHERE links LIKE '%github.com/SmirnovaOyama/parley"%'
       OR links LIKE '%github.com/SmirnovaOyama/dsh"%'
       OR name IN ('Parley', 'DeepSeek Harness');
