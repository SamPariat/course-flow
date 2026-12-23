// Package health answers whether the API can do its work.
package health

import (
	"context"
	"log/slog"
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

const probeTimeout = 2 * time.Second

// Report says which dependencies work.
type Report struct {
	Ready  bool
	Checks map[string]bool
}

// CheckReadiness asks every dependency whether it can be used.
type CheckReadiness struct {
	logger *slog.Logger
	probes []ports.HealthProbe
}

// NewCheckReadiness returns the use case.
func NewCheckReadiness(logger *slog.Logger, probes ...ports.HealthProbe) *CheckReadiness {
	return &CheckReadiness{logger: logger, probes: probes}
}

// Execute runs every probe. The reasons for a failure go to the log, not to the caller.
func (u *CheckReadiness) Execute(ctx context.Context) Report {
	report := Report{Ready: true, Checks: make(map[string]bool, len(u.probes))}

	for _, probe := range u.probes {
		err := check(ctx, probe)
		report.Checks[probe.Name()] = err == nil

		if err != nil {
			report.Ready = false

			u.logger.LogAttrs(ctx, slog.LevelError, "dependency unavailable",
				slog.String("dependency", probe.Name()), slog.Any("error", err))
		}
	}

	return report
}

func check(ctx context.Context, probe ports.HealthProbe) error {
	limited, cancel := context.WithTimeout(ctx, probeTimeout)
	defer cancel()

	return probe.Check(limited) //nolint:wrapcheck // Logged with the probe's name by the caller.
}
