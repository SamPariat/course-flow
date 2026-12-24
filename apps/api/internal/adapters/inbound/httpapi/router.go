// Package httpapi is the API's HTTP adapter.
package httpapi

import (
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/SamPariat/course-flow/apps/api/internal/app/health"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/requester"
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
	Site           Site
	Session        SessionCases
	SignIn         SignInCases
	// GraphQL answers POST /api/graphql for somebody who is signed in.
	GraphQL http.Handler
}

// Site is what the API has to know about the website.
type Site struct {
	// URL is its origin, such as https://courseflow.example, without a slash at the end.
	URL string
	// SecureCookies is false only for local use over http.
	SecureCookies bool
	// ProxySecret is what the website's host adds to every request it passes on. Empty means there is no such host.
	ProxySecret logging.Secret
}

// SessionCases are the use cases of a session that is there.
type SessionCases struct {
	Authenticate      *signin.AuthenticateSession
	SignOut           *signin.SignOut
	SignOutEverywhere *signin.SignOutEverywhere
	DeleteAccount     *signin.DeleteOwnAccount
	ChangePassword    *signin.ChangePassword
}

// SignInCases are the use cases of the ways in.
type SignInCases struct {
	SignIn           *signin.SignIn
	LookAtInvite     *signin.LookAtInvite
	AcceptInvite     *signin.AcceptInvite
	CreateDeviceLink *signin.CreateDeviceLink
	RedeemDeviceLink *signin.RedeemDeviceLink
	Owner            *signin.SignInAsOwner
}

// NewRouter returns the handler for every address the API answers.
//
//	@title			CourseFlow REST API
//	@version		1
//	@description	Sign-in, uploads, exports and health. Everything else is GraphQL.
//	@BasePath		/
func NewRouter(deps *Dependencies) (http.Handler, error) {
	// Release mode stops Gin printing its routes as plain text. accessLog and recoverPanics write JSON instead.
	gin.SetMode(gin.ReleaseMode)

	engine := gin.New()
	if err := engine.SetTrustedProxies(deps.TrustedProxies); err != nil {
		return nil, fmt.Errorf("trusted proxies: %w", err)
	}

	engine.HandleMethodNotAllowed = true
	engine.RedirectTrailingSlash = false

	engine.Use(scopeRequests, accessLog(deps.Logger, deps.Now), recoverPanics(deps.Logger), secureHeaders,
		guardProxy(deps.Site.ProxySecret), guardChanges(deps.Site.URL))
	engine.NoRoute(notFound)
	engine.NoMethod(notFound)

	checks := &healthHandler{readiness: deps.Readiness, release: deps.Release}
	engine.GET(routeLive, checks.live)
	engine.HEAD(routeLive, checks.live)
	engine.GET(routeReady, checks.ready)

	api := newAPIHandlers(deps)
	api.routes(engine, checks)

	addDevtools(engine)

	return engine, nil
}

func notFound(c *gin.Context) {
	refuse(c, http.StatusNotFound, codeNotFound, "There is nothing at this address.")
}

type apiHandlers struct {
	// Each request is counted by address before anybody is looked up, and then by person.
	addresses *RateLimiter
	people    *RateLimiter
	reports   *RateLimiter
	sessions  *sessionKeeper
	logs      *clientLogsHandler
	account   *accountHandler
	entry     *entryHandler
	graphql   http.Handler
}

func newAPIHandlers(deps *Dependencies) *apiHandlers {
	input := NewInputReader()
	sessions := &sessionKeeper{
		authenticate: deps.Session.Authenticate,
		signOut:      deps.Session.SignOut,
		cookies:      cookies{secure: deps.Site.SecureCookies, now: deps.Now},
		failures:     failures{logger: deps.Logger},
	}

	return &apiHandlers{
		addresses: NewRateLimiter(deps.Now, Allowance{PerMinute: addressPerMinute, Burst: addressBurst}),
		people:    NewRateLimiter(deps.Now, Allowance{PerMinute: personPerMinute, Burst: personBurst}),
		reports:   NewRateLimiter(deps.Now, Allowance{PerMinute: reportsPerMinute, Burst: reportsBurst}),
		sessions:  sessions,
		logs:      &clientLogsHandler{input: input, logger: deps.Logger},
		account: &accountHandler{
			input: input, sessions: sessions, everyone: deps.Session.SignOutEverywhere,
			deleteOwn: deps.Session.DeleteAccount, change: deps.Session.ChangePassword,
		},
		entry: &entryHandler{
			now:   deps.Now,
			input: input, sessions: sessions, signIn: deps.SignIn.SignIn,
			look: deps.SignIn.LookAtInvite, accept: deps.SignIn.AcceptInvite,
			create: deps.SignIn.CreateDeviceLink, redeem: deps.SignIn.RedeemDeviceLink, owner: deps.SignIn.Owner,
		},
		graphql: deps.GraphQL,
	}
}

func (a *apiHandlers) routes(engine *gin.Engine, checks *healthHandler) {
	identify := a.sessions.identify(a.sessions.failures.answer)
	byAddress := a.addresses.middleware(addressOf, tooManyProblem)
	byPerson := a.people.middleware(personOf, tooManyProblem)

	version1 := engine.Group("/api/v1", byAddress, identify, byPerson)
	version1.GET("/status", checks.status)
	// Last, as it refills the slowest: the Retry-After it answers is then long enough for the others too.
	version1.POST("/client-logs", a.reports.middleware(addressOf, tooManyProblem), a.logs.receive)
	version1.GET("/session", a.account.session)
	version1.POST("/session", a.entry.signInWithPassword)
	version1.DELETE("/session", a.account.signOut)
	version1.PUT("/password", a.account.changePassword)
	version1.DELETE("/sessions", a.account.signOutEverywhere)
	version1.DELETE("/account", a.account.remove)
	version1.POST("/invites/look", a.entry.lookAtInvite)
	version1.POST("/invites/accept", a.entry.acceptInvite)
	version1.POST("/device-links", a.entry.createDeviceLink)
	version1.POST("/device-links/redeem", a.entry.redeemDeviceLink)
	version1.POST("/owner/session", a.entry.ownerSession)

	if a.graphql != nil {
		engine.POST("/api/graphql", byAddress, identify, byPerson, a.signedInOnly, gin.WrapH(a.graphql))
	}
}

// signedInOnly answers in GraphQL's own shape, which is what the website reads at that address.
func (*apiHandlers) signedInOnly(c *gin.Context) {
	if _, found := requester.From(c.Request.Context()); found {
		return
	}

	code := string(refusal.ErrSignedOut)
	if scope, found := logging.ScopeFrom(c.Request.Context()); found {
		scope.SetErrorCode(code)
	}

	c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
		"errors": []gin.H{{"message": code, "extensions": gin.H{"code": code}}},
	})
}
