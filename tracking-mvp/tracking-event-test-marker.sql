-- Execute somente se a coluna ainda não existir; mantém eventos antigos como desconhecidos.
ALTER TABLE tracking_events ADD COLUMN is_test TINYINT UNSIGNED NULL DEFAULT NULL;
