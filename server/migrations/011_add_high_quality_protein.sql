ALTER TABLE products ADD COLUMN high_quality_protein INTEGER NOT NULL DEFAULT 0
  CHECK (high_quality_protein IN (0, 1));
