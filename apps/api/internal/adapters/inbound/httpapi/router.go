// Package httpapi is the API's HTTP adapter.
package httpapi

import (
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/SamPariat/course-flow/apps/api/internal/app/health"
)

const (
	routeLive  = "/healthz"
	routeReady = "/readyz"
)

// Dependencies is everything the HTTP adapter needs.
type Dependencies struct {
	Logger         *slog.Logger
	Now            func() time.Time
	Readiness      *health.CheckReadiness
	TrustedProxies []string
	Release        string
}

// NewRouter returns the handler for every address the API answers.
//
//	@title			CourseFlow REST API
//	@version		1
//	@description	Sign-in, uploads, exports and health. Everything else is GraphQL.
//	@BasePath		/
func NewRouter(deps Dependencies) (http.Handler, error) {
	// Release mode stops Gin printing its routes as plain text. accessLog and recoverPanics write JSON instead.
	gin.SetMode(gin.ReleaseMode)

	engine := gin.New()
	if err := engine.SetTrustedProxies(deps.TrustedProxies); err != nil {
		return nil, fmt.Errorf("trusted proxies: %w", err)
	}

	engine.HandleMethodNotAllowed = true
	engine.RedirectTrailingSlash = false

	engine.Use(scopeRequests, accessLog(deps.Logger, deps.Now), recoverPanics(deps.Logger), secureHeaders)
	engine.NoRoute(notFound)
	engine.NoMethod(notFound)

	checks := &healthHandler{readiness: deps.Readiness, release: deps.Release}
	engine.GET(routeLive, checks.live)
	engine.HEAD(routeLive, checks.live)
	engine.GET(routeReady, checks.ready)

	limiter := NewRateLimiter(deps.Now)
	input := NewInputReader()
	logs := &clientLogsHandler{input: input, logger: deps.Logger}

	version1 := engine.Group("/api/v1", limiter.middleware)
	version1.GET("/status", checks.status)
	version1.POST("/client-logs", logs.receive)

	addDevtools(engine)

	return engine, nil
}

func notFound(c *gin.Context) {
	refuse(c, http.StatusNotFound, codeNotFound, "There is nothing at this address.")
}
