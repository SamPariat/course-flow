package bootstrap

import (
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/resolvers"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/httpapi"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/cedar"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/passwords"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/received"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/secrets"
	"github.com/SamPariat/course-flow/apps/api/internal/app/courses"
	"github.com/SamPariat/course-flow/apps/api/internal/app/features"
	"github.com/SamPariat/course-flow/apps/api/internal/app/health"
	"github.com/SamPariat/course-flow/apps/api/internal/app/invites"
	"github.com/SamPariat/course-flow/apps/api/internal/app/materials"
	"github.com/SamPariat/course-flow/apps/api/internal/app/people"
	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
	"github.com/SamPariat/course-flow/apps/api/internal/app/syllabuses"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

// parts are the adapters that the use cases are made of.
type parts struct {
	app        *postgres.AppDatabase
	auth       *postgres.AuthDatabase
	attempts   *postgres.Attempts
	authorizer *cedar.Authorizer
	secrets    *secrets.Secrets
	passwords  *passwords.Passwords
	clock      func() time.Time
	site       string
	received   *received.Library
}

// newHandler wires everything that answers a request. hashing is what a password costs: the program passes
// passwords.DefaultSettings, and no setting changes it.
func newHandler(
	config *Config, database *postgres.Database, logger *slog.Logger, hashing passwords.Settings,
) (http.Handler, error) {
	made, err := newParts(config, database, hashing)
	if err != nil {
		return nil, err
	}

	graph, err := graphqlapi.NewHandler(graphqlapi.Dependencies{
		Logger:    logger,
		Resolvers: made.resolvers(),
		Features:  graphqlapi.NewFeatures(features.NewIsFeatureOn(made.app, made.authorizer)),
	})
	if err != nil {
		return nil, fmt.Errorf("build GraphQL: %w", err)
	}

	router, err := httpapi.NewRouter(&httpapi.Dependencies{
		Logger:         logger,
		Now:            made.clock,
		Readiness:      health.NewCheckReadiness(logger, database),
		TrustedProxies: config.TrustedProxies,
		Release:        config.Release,
		Site: httpapi.Site{
			URL: config.SiteURL, SecureCookies: config.CookieSecure, ProxySecret: config.SiteProxySecret,
		},
		Session: made.sessionCases(),
		SignIn:  made.signInCases(),
		GraphQL: graph,
	})
	if err != nil {
		return nil, fmt.Errorf("build router: %w", err)
	}

	return limitTime(router), nil
}

func newParts(config *Config, database *postgres.Database, hashing passwords.Settings) (*parts, error) {
	authorizer, err := cedar.New()
	if err != nil {
		return nil, fmt.Errorf("prepare permissions: %w", err)
	}

	made, err := secrets.New(config.OwnerSetupCode)
	if err != nil {
		return nil, fmt.Errorf("prepare secrets: %w", err)
	}

	documents, err := received.New()
	if err != nil {
		return nil, fmt.Errorf("prepare the received syllabi: %w", err)
	}

	return &parts{
		received:   documents,
		app:        postgres.NewAppDatabase(database, time.Now),
		auth:       postgres.NewAuthDatabase(database),
		attempts:   postgres.NewAttempts(database),
		authorizer: authorizer,
		secrets:    made,
		passwords:  passwords.New(hashing),
		clock:      time.Now,
		site:       config.SiteURL,
	}, nil
}

func (p *parts) sessionCases() httpapi.SessionCases {
	return httpapi.SessionCases{
		Authenticate:      signin.NewAuthenticateSession(p.auth, p.secrets, p.clock),
		SignOut:           signin.NewSignOut(p.auth, p.secrets),
		SignOutEverywhere: signin.NewSignOutEverywhere(p.app, p.authorizer),
		DeleteAccount: signin.NewDeleteOwnAccount(
			p.app, p.auth, p.authorizer, p.passwords, p.attempts, p.clock),
		ChangePassword: signin.NewChangePassword(p.auth, p.authorizer, p.passwords, p.attempts, p.clock),
	}
}

func (p *parts) signInCases() httpapi.SignInCases {
	return httpapi.SignInCases{
		SignIn:           signin.NewSignIn(p.auth, p.secrets, p.passwords, p.attempts, p.clock),
		LookAtInvite:     signin.NewLookAtInvite(p.auth, p.secrets, p.clock),
		AcceptInvite:     signin.NewAcceptInvite(p.auth, p.secrets, p.passwords, p.attempts, p.clock),
		CreateDeviceLink: signin.NewCreateDeviceLink(p.app, p.authorizer, p.secrets, p.clock),
		RedeemDeviceLink: signin.NewRedeemDeviceLink(p.auth, p.secrets, p.attempts, p.clock),
		Owner:            signin.NewSignInAsOwner(p.auth, p.secrets, p.passwords, p.attempts, p.clock),
	}
}

func (p *parts) resolvers() *resolvers.Resolver {
	return &resolvers.Resolver{
		Now:        p.clock,
		Courses:    p.courseCases(),
		Syllabuses: p.syllabusCases(),
		Materials:  p.materialCases(),
		People: resolvers.PeopleCases{
			ReadOwn:       people.NewReadOwnAccount(p.app, p.authorizer),
			UpdateProfile: people.NewUpdateOwnProfile(p.app, p.authorizer),
			List:          people.NewListPeople(p.app, p.authorizer),
			SetStatus:     people.NewSetPersonStatus(p.app, p.authorizer),
			SignOut:       people.NewSignOutPerson(p.app, p.authorizer),
			Remove:        people.NewRemovePerson(p.app, p.authorizer),
		},
		Invites: resolvers.InviteCases{
			List:       invites.NewListInvites(p.app, p.authorizer, p.clock),
			Revoke:     invites.NewRevokeInvite(p.app, p.authorizer, p.clock),
			People:     invites.NewInvitePeople(p.app, p.authorizer, p.secrets, p.clock, p.site),
			ClassLink:  invites.NewCreateClassLink(p.app, p.authorizer, p.secrets, p.clock, p.site),
			SignInLink: invites.NewCreateSignInLink(p.app, p.authorizer, p.secrets, p.clock, p.site),
			Preview:    invites.NewPreviewPeopleUpload(p.app, p.authorizer),
		},
		Flags: resolvers.FlagCases{
			List:            features.NewListFlags(p.app, p.authorizer),
			Set:             features.NewSetFlag(p.app, p.authorizer, p.clock),
			SetException:    features.NewSetFlagException(p.app, p.authorizer, p.clock),
			RemoveException: features.NewRemoveFlagException(p.app, p.authorizer, p.clock),
		},
	}
}

func (p *parts) courseCases() resolvers.CourseCases {
	return resolvers.CourseCases{
		List:        courses.NewListCourses(p.app, p.authorizer),
		ListManaged: courses.NewListManagedCourses(p.app, p.authorizer),
		Read:        courses.NewReadCourse(p.app, p.authorizer),
		Subjects:    courses.NewListSubjects(p.app, p.authorizer),
		Students:    courses.NewListCourseStudents(p.app, p.authorizer),
		Editors:     courses.NewListCourseEditors(p.app, p.authorizer),
		Create:      courses.NewCreateCourse(p.app, p.authorizer),
		Update:      courses.NewUpdateCourse(p.app, p.authorizer),
		UpdateName:  courses.NewUpdateSubject(p.app, p.authorizer),
		Give:        courses.NewGiveCourse(p.app, p.authorizer),
		Take:        courses.NewTakeCourse(p.app, p.authorizer),
		SetSwitches: courses.NewSetCourseEditor(p.app, p.authorizer),
	}
}

func (p *parts) syllabusCases() resolvers.SyllabusCases {
	return resolvers.SyllabusCases{
		Read:     syllabuses.NewReadSyllabus(p.app, p.authorizer),
		Received: syllabuses.NewListReceivedSyllabi(p.app, p.authorizer, p.received),
		Preview:  syllabuses.NewPreviewSyllabus(p.app, p.authorizer),
		Import:   syllabuses.NewImportSyllabus(p.app, p.authorizer, p.received, syllabus.RandomID, p.clock),
		Remove:   syllabuses.NewRemoveSyllabus(p.app, p.authorizer, p.clock),
		Change:   syllabuses.NewChangeSyllabus(p.app, p.authorizer, syllabus.RandomID, p.clock),
		Merge:    syllabuses.NewMergeRepeatedTopics(p.app, p.authorizer, p.clock),
		Undo:     syllabuses.NewUndoMerge(p.app, p.authorizer, p.clock),
	}
}

func (p *parts) materialCases() resolvers.MaterialCases {
	return resolvers.MaterialCases{
		ListCourse: materials.NewListCourseMaterial(p.app, p.authorizer, p.clock),
		Item:       materials.NewReadMaterial(p.app, p.authorizer, p.clock),
		Library:    materials.NewListLibrary(p.app, p.authorizer),
		ReadOne:    materials.NewReadLibraryMaterial(p.app, p.authorizer),
		Add:        materials.NewAddMaterial(p.app, p.authorizer, p.clock),
		Update:     materials.NewUpdateMaterial(p.app, p.authorizer, p.clock),
		Publish:    materials.NewSetMaterialPublished(p.app, p.authorizer, p.clock),
		Move:       materials.NewMoveMaterial(p.app, p.authorizer, p.clock),
		Delete:     materials.NewDeleteMaterial(p.app, p.authorizer, p.clock),
		Restore:    materials.NewRestoreMaterial(p.app, p.authorizer, p.clock),
		Status:     materials.NewSetMaterialStatus(p.app, p.authorizer, p.clock),
	}
}
