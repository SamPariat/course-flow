package httpapi

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/SamPariat/course-flow/apps/api/internal/app/health"
)

type healthHandler struct {
	readiness *health.CheckReadiness
	release   string
}

// StatusAnswer tells the website that the API is awake and which commit it was built from.
type StatusAnswer struct {
	Status  string `json:"status"  example:"ok"`
	Release string `json:"release" example:"a1b2c3d"`
}

// HealthAnswer is the body of both health addresses.
type HealthAnswer struct {
	Status string          `json:"status"           example:"ok"`
	Checks map[string]bool `json:"checks,omitempty"`
}

// live answers as long as the process runs. Render and the container use it.
//
//	@Summary	Is the API running?
//	@Tags		health
//	@Produce	json
//	@Success	200	{object}	HealthAnswer
//	@Router		/healthz [get]
func (*healthHandler) live(c *gin.Context) {
	c.JSON(http.StatusOK, HealthAnswer{Status: "ok", Checks: nil})
}

// ready answers whether the API can do its work, database included.
//
//	@Summary	Can the API do its work?
//	@Tags		health
//	@Produce	json
//	@Success	200	{object}	HealthAnswer
//	@Failure	503	{object}	HealthAnswer
//	@Router		/readyz [get]
func (h *healthHandler) ready(c *gin.Context) {
	report := h.readiness.Execute(c.Request.Context())
	if !report.Ready {
		c.JSON(http.StatusServiceUnavailable, HealthAnswer{Status: codeUnavailable, Checks: report.Checks})

		return
	}

	c.JSON(http.StatusOK, HealthAnswer{Status: "ok", Checks: report.Checks})
}

// status is the website's own check. It wakes the API when it was asleep.
//
//	@Summary	Is the API awake, and which build is it?
//	@Tags		health
//	@Produce	json
//	@Success	200	{object}	StatusAnswer
//	@Failure	429	{object}	Problem
//	@Router		/api/v1/status [get]
func (h *healthHandler) status(c *gin.Context) {
	c.JSON(http.StatusOK, StatusAnswer{Status: "ok", Release: h.release})
}
