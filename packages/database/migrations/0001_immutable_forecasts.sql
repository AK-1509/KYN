-- Forecast snapshots are immutable once written (spec §16, §18). Deletion is still allowed for
-- account deletion; updates are refused at the database level.
CREATE TRIGGER IF NOT EXISTS forecast_snapshots_immutable
BEFORE UPDATE ON forecast_snapshots
BEGIN
  SELECT RAISE(ABORT, 'forecast snapshots are immutable');
END;
