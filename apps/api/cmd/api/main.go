// Command api serves CourseFlow's API.
//
//	api serve        apply database migrations, then serve requests (the default)
//	api migrate      apply database migrations and stop
//	api healthcheck  ask a running API whether it is up (used by the container)
package main

import (
	"context"
	"os"
	"os/signal"
	"syscall"

	"github.com/SamPariat/course-flow/apps/api/internal/bootstrap"
)

func main() {
	os.Exit(run())
}

func run() int {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	return bootstrap.NewCLI(os.Stdout, os.Environ()).Run(ctx, os.Args[1:])
}
