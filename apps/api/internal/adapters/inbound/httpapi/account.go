package httpapi

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/requester"
)

const bodyLimit = 4 << 10

// SessionAnswer says whether this browser is signed in.
type SessionAnswer struct {
	SignedIn bool `json:"signedIn" example:"true"`
}

// NoInput is the body of a request that says nothing: an empty JSON object.
type NoInput struct{}

// DeleteAccountRequest is the person's own password, typed to show that it is them.
type DeleteAccountRequest struct {
	Password Password `json:"password" swaggertype:"string"`
}

// ChangePasswordRequest is the password there is and the one wanted.
type ChangePasswordRequest struct {
	CurrentPassword Password `json:"currentPassword" swaggertype:"string"`
	NewPassword     Password `json:"newPassword"     swaggertype:"string"`
}

type accountHandler struct {
	input     *InputReader
	sessions  *sessionKeeper
	everyone  *signin.SignOutEverywhere
	deleteOwn *signin.DeleteOwnAccount
	change    *signin.ChangePassword
}

// session says whether there is a session.
//
//	@Summary	Am I signed in?
//	@Tags		session
//	@Produce	json
//	@Success	200	{object}	SessionAnswer
//	@Failure	429	{object}	Problem
//	@Router		/api/v1/session [get]
func (*accountHandler) session(c *gin.Context) {
	_, signedIn := requester.From(c.Request.Context())
	c.JSON(http.StatusOK, SessionAnswer{SignedIn: signedIn})
}

// signOut ends this browser's session. Somebody already signed out gets the same answer.
//
//	@Summary	Sign this browser out
//	@Tags		session
//	@Accept		json
//	@Param		nothing	body	NoInput	true	"An empty object"
//	@Success	204
//	@Failure	403	{object}	Problem
//	@Router		/api/v1/session [delete]
func (h *accountHandler) signOut(c *gin.Context) {
	if !h.read(c, &NoInput{}) {
		return
	}

	err := h.sessions.signOut.Execute(c.Request.Context(), signin.SignOutInput{Token: tokenOf(c)})
	if err != nil {
		h.sessions.failures.answer(c, err)

		return
	}

	h.signedOut(c)
}

// signOutEverywhere ends every session of the person asking.
//
//	@Summary	Sign out everywhere
//	@Tags		session
//	@Accept		json
//	@Param		nothing	body	NoInput	true	"An empty object"
//	@Success	204
//	@Failure	401	{object}	Problem
//	@Failure	403	{object}	Problem
//	@Router		/api/v1/sessions [delete]
func (h *accountHandler) signOutEverywhere(c *gin.Context) {
	viewer, ok := h.sessions.viewer(c)
	if !ok || !h.read(c, &NoInput{}) {
		return
	}

	err := h.everyone.Execute(c.Request.Context(), signin.SignOutEverywhereInput{Viewer: viewer})
	if err != nil {
		h.sessions.failures.answer(c, err)

		return
	}

	h.signedOut(c)
}

// changePassword sets another password, and ends every other way in. This browser stays signed in.
//
//	@Summary	Change my password
//	@Tags		session
//	@Accept		json
//	@Param		passwords	body	ChangePasswordRequest	true	"The one there is and the one wanted"
//	@Success	204
//	@Failure	401	{object}	Problem
//	@Failure	403	{object}	Problem
//	@Failure	422	{object}	Problem
//	@Failure	429	{object}	Problem
//	@Router		/api/v1/password [put]
func (h *accountHandler) changePassword(c *gin.Context) {
	viewer, ok := h.sessions.viewer(c)
	if !ok {
		return
	}

	var request ChangePasswordRequest
	if !h.read(c, &request) {
		return
	}

	err := h.change.Execute(c.Request.Context(), &signin.ChangePasswordInput{
		Viewer:  viewer,
		Current: request.CurrentPassword.Secret,
		New:     request.NewPassword.Secret,
		Caller:  callerOf(c),
	})
	if err != nil {
		h.sessions.failures.answer(c, err)

		return
	}

	c.Status(http.StatusNoContent)
}

// remove deletes the person's own account.
//
//	@Summary	Delete my account and everything in it
//	@Tags		session
//	@Accept		json
//	@Param		account	body	DeleteAccountRequest	true	"My own password"
//	@Success	204
//	@Failure	401	{object}	Problem
//	@Failure	403	{object}	Problem
//	@Failure	409	{object}	Problem
//	@Failure	422	{object}	Problem
//	@Failure	429	{object}	Problem
//	@Router		/api/v1/account [delete]
func (h *accountHandler) remove(c *gin.Context) {
	viewer, ok := h.sessions.viewer(c)
	if !ok {
		return
	}

	var request DeleteAccountRequest
	if !h.read(c, &request) {
		return
	}

	err := h.deleteOwn.Execute(c.Request.Context(),
		&signin.DeleteOwnAccountInput{Viewer: viewer, Password: request.Password.Secret, Caller: callerOf(c)})
	if err != nil {
		h.sessions.failures.answer(c, err)

		return
	}

	h.signedOut(c)
}

func (h *accountHandler) read(c *gin.Context, target any) bool {
	return readInput(c, h.input, target)
}

func (h *accountHandler) signedOut(c *gin.Context) {
	h.sessions.cookies.clear(c, sessionCookie)
	c.Status(http.StatusNoContent)
}

// readInput reads a small body, and answers for one that cannot be used.
func readInput(c *gin.Context, input *InputReader, target any) bool {
	if err := input.Read(c, bodyLimit, target); err != nil {
		refuseInput(c, err)

		return false
	}

	return true
}
