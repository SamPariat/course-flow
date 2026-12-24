//go:build !devtools

package graphqlapi

// Without the devtools tag only saved operations run, and the schema cannot be asked about.
const devtools = false
