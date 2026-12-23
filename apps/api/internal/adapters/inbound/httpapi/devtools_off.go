//go:build !devtools

package httpapi

import "github.com/gin-gonic/gin"

// addDevtools adds nothing: Swagger is not part of a normal build.
func addDevtools(*gin.Engine) {}
