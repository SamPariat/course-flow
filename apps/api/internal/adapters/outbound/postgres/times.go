package postgres

import "time"

// utc is for a moment that may be missing. pgx reads moments in the server's own zone.
func utc(moment *time.Time) *time.Time {
	if moment == nil {
		return nil
	}

	converted := moment.UTC()

	return &converted
}
