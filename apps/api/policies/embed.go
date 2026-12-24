// cspell:words cedarschema

// Package policies carries the Cedar policies inside the binary, so an image can never run with the wrong ones.
package policies

import _ "embed" // For the go:embed lines.

//go:embed courseflow.cedar
var policies []byte

//go:embed courseflow.cedarschema
var schema []byte

// Policies returns the policies.
func Policies() []byte { return policies }

// Schema returns what the policies may speak about.
func Schema() []byte { return schema }
