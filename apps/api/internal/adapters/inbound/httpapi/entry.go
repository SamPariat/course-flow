// cspell:words Asha

package httpapi

import (
	"math"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// LookAtInviteRequest is the secret of a link, which the page takes from after the #.
type LookAtInviteRequest struct {
	Token string `json:"token" validate:"required,max=200"`
}

// InviteAnswer is what the page behind a link may show. Name and address belong to personal invites only.
type InviteAnswer struct {
	Kind        string  `json:"kind"        example:"personal"            enums:"personal,class,sign_in"`
	DisplayName *string `json:"displayName" example:"Asha"`
	Email       *string `json:"email"       example:"student@example.com"`
}

// AcceptInviteRequest uses any link. The address is for class links, where it is needed. A sign-in link ignores the
// address, the name and the time zone.
type AcceptInviteRequest struct {
	Token       string   `json:"token"       validate:"required,max=200"`
	Password    Password `json:"password"    swaggertype:"string"`
	Email       string   `json:"email"       validate:"max=254"          example:"student@example.com"`
	DisplayName string   `json:"displayName" validate:"max=200"          example:"Asha"`
	TimeZone    string   `json:"timeZone"    validate:"max=64"           example:"Asia/Kolkata"`
}

// SignInRequest is what somebody typed on the sign-in page.
type SignInRequest struct {
	Email    string   `json:"email"    validate:"max=254"   example:"student@example.com"`
	Password Password `json:"password" swaggertype:"string"`
}

// DeviceCodeAnswer is a code to type on another device. It is shown once. The seconds left are counted on the API's
// clock, for a device whose own clock is wrong.
type DeviceCodeAnswer struct {
	Code        string    `json:"code"        example:"ABCD-EFGH"`
	ExpiresAt   time.Time `json:"expiresAt"`
	SecondsLeft int       `json:"secondsLeft" example:"300"`
}

// RedeemDeviceLinkRequest is what somebody typed on the new device.
type RedeemDeviceLinkRequest struct {
	Code string `json:"code" validate:"required,max=40" example:"ABCD-EFGH"`
}

// OwnerSessionRequest is the setup code and the owner's password from now on. The rest is read only when there is no
// owner yet.
type OwnerSessionRequest struct {
	Code        string   `json:"code"        validate:"required,max=200"`
	Password    Password `json:"password"    swaggertype:"string"`
	Email       string   `json:"email"       validate:"max=254"          example:"owner@example.com"`
	DisplayName string   `json:"displayName" validate:"max=200"          example:"Sam"`
	TimeZone    string   `json:"timeZone"    validate:"max=64"           example:"Asia/Kolkata"`
}

type entryHandler struct {
	now      func() time.Time
	input    *InputReader
	sessions *sessionKeeper
	signIn   *signin.SignIn
	look     *signin.LookAtInvite
	accept   *signin.AcceptInvite
	create   *signin.CreateDeviceLink
	redeem   *signin.RedeemDeviceLink
	owner    *signin.SignInAsOwner
}

// signInWithPassword signs somebody in with their address and password.
//
//	@Summary	Sign in with e-mail and password
//	@Tags		sign-in
//	@Accept		json
//	@Param		who	body	SignInRequest	true	"Address and password"
//	@Success	204
//	@Failure	403	{object}	Problem
//	@Failure	422	{object}	Problem
//	@Failure	429	{object}	Problem
//	@Router		/api/v1/session [post]
func (h *entryHandler) signInWithPassword(c *gin.Context) {
	var request SignInRequest
	if !readInput(c, h.input, &request) {
		return
	}

	signedIn, err := h.signIn.Execute(c.Request.Context(), signin.SignInInput{
		Email:    request.Email,
		Password: request.Password.Secret,
		Caller:   callerOf(c),
		Present:  tokenOf(c),
	})
	h.enter(c, signedIn, err)
}

// lookAtInvite reads a link without spending it.
//
//	@Summary	What is behind this link?
//	@Tags		sign-in
//	@Accept		json
//	@Produce	json
//	@Param		link	body		LookAtInviteRequest	true	"The secret of the link"
//	@Success	200		{object}	InviteAnswer
//	@Failure	403		{object}	Problem
//	@Failure	404		{object}	Problem
//	@Failure	409		{object}	Problem
//	@Failure	410		{object}	Problem
//	@Failure	422		{object}	Problem
//	@Router		/api/v1/invites/look [post]
func (h *entryHandler) lookAtInvite(c *gin.Context) {
	var request LookAtInviteRequest
	if !readInput(c, h.input, &request) {
		return
	}

	found, err := h.look.Execute(c.Request.Context(),
		signin.LookAtInviteInput{Token: identity.NewSecret(request.Token)})
	if err != nil {
		h.sessions.failures.answer(c, err)

		return
	}

	c.JSON(http.StatusOK, InviteAnswer{
		Kind:        string(found.Kind),
		DisplayName: given(found.DisplayName),
		Email:       given(found.Email.Reveal()),
	})
}

// acceptInvite signs the holder of a link in.
//
//	@Summary	Use an invite or a sign-in link
//	@Tags		sign-in
//	@Accept		json
//	@Param		link	body	AcceptInviteRequest	true	"The link, and who is joining"
//	@Success	204
//	@Failure	403	{object}	Problem
//	@Failure	404	{object}	Problem
//	@Failure	409	{object}	Problem
//	@Failure	410	{object}	Problem
//	@Failure	422	{object}	Problem
//	@Failure	429	{object}	Problem
//	@Router		/api/v1/invites/accept [post]
func (h *entryHandler) acceptInvite(c *gin.Context) {
	var request AcceptInviteRequest
	if !readInput(c, h.input, &request) {
		return
	}

	signedIn, err := h.accept.Execute(c.Request.Context(), &signin.AcceptInviteInput{
		Token:       identity.NewSecret(request.Token),
		Password:    request.Password.Secret,
		Email:       request.Email,
		DisplayName: request.DisplayName,
		TimeZone:    request.TimeZone,
		Caller:      callerOf(c),
		Present:     tokenOf(c),
	})
	h.enter(c, signedIn, err)
}

// createDeviceLink makes a code on a signed-in device.
//
//	@Summary	Make a code for another device
//	@Tags		sign-in
//	@Accept		json
//	@Produce	json
//	@Param		nothing	body		NoInput	true	"An empty object"
//	@Success	201		{object}	DeviceCodeAnswer
//	@Failure	401		{object}	Problem
//	@Failure	403		{object}	Problem
//	@Router		/api/v1/device-links [post]
func (h *entryHandler) createDeviceLink(c *gin.Context) {
	viewer, ok := h.sessions.viewer(c)
	if !ok || !readInput(c, h.input, &NoInput{}) {
		return
	}

	made, err := h.create.Execute(c.Request.Context(), signin.CreateDeviceLinkInput{Viewer: viewer})
	if err != nil {
		h.sessions.failures.answer(c, err)

		return
	}

	c.JSON(http.StatusCreated, DeviceCodeAnswer{
		Code:        made.Code.Reveal(),
		ExpiresAt:   made.ExpiresAt.UTC(),
		SecondsLeft: secondsUntil(h.now(), made.ExpiresAt),
	})
}

// redeemDeviceLink signs a new device in with a code.
//
//	@Summary	Sign in with a code from another device
//	@Tags		sign-in
//	@Accept		json
//	@Param		code	body	RedeemDeviceLinkRequest	true	"The code"
//	@Success	204
//	@Failure	403	{object}	Problem
//	@Failure	404	{object}	Problem
//	@Failure	422	{object}	Problem
//	@Failure	429	{object}	Problem
//	@Router		/api/v1/device-links/redeem [post]
func (h *entryHandler) redeemDeviceLink(c *gin.Context) {
	var request RedeemDeviceLinkRequest
	if !readInput(c, h.input, &request) {
		return
	}

	signedIn, err := h.redeem.Execute(c.Request.Context(),
		signin.RedeemDeviceLinkInput{Code: request.Code, Caller: callerOf(c), Present: tokenOf(c)})
	h.enter(c, signedIn, err)
}

// ownerSession makes the first owner, or signs them back in.
//
//	@Summary	Sign in as the owner with the setup code
//	@Tags		sign-in
//	@Accept		json
//	@Param		owner	body	OwnerSessionRequest	true	"The setup code"
//	@Success	204
//	@Failure	403	{object}	Problem
//	@Failure	404	{object}	Problem
//	@Failure	409	{object}	Problem
//	@Failure	422	{object}	Problem
//	@Failure	429	{object}	Problem
//	@Router		/api/v1/owner/session [post]
func (h *entryHandler) ownerSession(c *gin.Context) {
	var request OwnerSessionRequest
	if !readInput(c, h.input, &request) {
		return
	}

	signedIn, err := h.owner.Execute(c.Request.Context(), &signin.SignInAsOwnerInput{
		Code:        identity.NewSecret(request.Code),
		Password:    request.Password.Secret,
		Email:       request.Email,
		DisplayName: request.DisplayName,
		TimeZone:    request.TimeZone,
		Caller:      callerOf(c),
		Present:     tokenOf(c),
	})
	h.enter(c, signedIn, err)
}

// enter answers a way in: the cookie, or why not.
//
//nolint:gocritic // By value, so that nothing can be missing where the cookie is made from it.
func (h *entryHandler) enter(c *gin.Context, signedIn signin.SignedIn, err error) {
	if err != nil {
		h.sessions.failures.answer(c, err)

		return
	}

	h.sessions.start(c, &signedIn)
	c.Status(http.StatusNoContent)
}

// secondsUntil counts whole seconds, a started one included, and never less than none.
func secondsUntil(now, then time.Time) int {
	return max(0, int(math.Ceil(then.Sub(now).Seconds())))
}

// given is nil for a text that is not there.
func given(text string) *string {
	if text == "" {
		return nil
	}

	return &text
}
