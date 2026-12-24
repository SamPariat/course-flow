//go:build devtools

package graphqlapi

// A devtools build also takes any query and answers introspection. There is no GraphiQL page: it needs scripts from
// another site.
const devtools = true
