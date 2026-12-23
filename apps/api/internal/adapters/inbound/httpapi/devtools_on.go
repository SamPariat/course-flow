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
	engine.GET("/swagger/*any", ginswagger.WrapHandler(swaggerfiles.Handler))
}
