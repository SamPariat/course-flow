// Package db carries the SQL migrations inside the binary, so an image can never run with the wrong ones.
package db

import (
	"embed"
	"io/fs"
)

//go:embed migrations/*.sql
var files embed.FS

// Migrations returns the migration files.
func Migrations() (fs.FS, error) {
	return fs.Sub(files, "migrations") //nolint:wrapcheck // The path is fixed, so there is nothing to add.
}
