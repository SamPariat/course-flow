//go:build devtools

package httpapi

import (
	"github.com/gin-gonic/gin"
	swaggerfiles "github.com/swaggo/files"
	ginswagger "github.com/swaggo/gin-swagger"

	_ "github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/httpapi/openapi" // The generated description.
)

// addDevtools serves Swagger at /swagger/index.html. Only `-tags devtools` compiles this file.
func addDevtools(engine *gin.Engine) {
	// Go's file server takes Cache-Control off what it answers to a range it cannot serve, and nothing here needs
	// ranges.
	wholeFiles := func(c *gin.Context) { c.Request.Header.Del("Range") }
	engine.GET("/swagger/*any", wholeFiles, ginswagger.WrapHandler(swaggerfiles.Handler))
}
