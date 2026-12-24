//go:build integration

package bootstrap

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const campus = "198.51.100.7:40000"

// classOf signs in that many students, each from somewhere else, and then puts them all behind one address.
func classOf(t *testing.T, story *journey, size int) []*browser {
	t.Helper()

	people := make([]any, 0, size)
	for index := range size {
		people = append(people, map[string]any{"email": fmt.Sprintf("canary.%03d@example.com", index)})
	}

	var made []newInvite

	story.owner.data(t, "InvitePeople", map[string]any{"people": people}, "invitePeople", &made)
	require.Len(t, made, size)

	class := make([]*browser, 0, size)

	for _, invite := range made {
		who := story.browser()
		got := who.post(t, "/invites/accept", acceptance(story.linkToken(t, invite.URL)))
		require.Equal(t, http.StatusNoContent, got.status, got.body)

		who.address = campus
		class = append(class, who)
	}

	return class
}

func TestAClassBehindOneAddressCanOpenTheAppTogether(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)

	for index, student := range classOf(t, story, 100) {
		t.Run(fmt.Sprintf("student %d", index), func(t *testing.T) {
			t.Parallel()

			got := student.send(t, http.MethodGet, "/api/v1/session", nil)
			assert.Equal(t, http.StatusOK, got.status, got.body)

			for _, query := range []string{"Viewer", "Courses", "Viewer", "Courses"} {
				got = student.run(t, query, nil)
				assert.Equal(t, http.StatusOK, got.status, got.body)
				assert.NotContains(t, got.body, `"errors"`)
			}
		})
	}
}

func TestOnePersonCannotUseUpTheAllowanceOfAnother(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)
	class := classOf(t, story, 2)

	allowed := 0

	var refused answer

	// The allowance refills while this runs, so it is not known which request is the first one too many.
	for range 200 {
		refused = class[0].send(t, http.MethodGet, "/api/v1/session", nil)
		if refused.status != http.StatusOK {
			break
		}

		allowed++
	}

	require.Equal(t, http.StatusTooManyRequests, refused.status, refused.body)
	assert.Equal(t, "TOO_MANY_REQUESTS", refused.code(t))
	assert.Equal(t, "1", refused.header.Get("Retry-After"))
	assert.GreaterOrEqual(t, allowed, 60)

	got := class[1].send(t, http.MethodGet, "/api/v1/session", nil)
	assert.Equal(t, http.StatusOK, got.status, got.body)

	// The same person from another address is still the same person.
	// An allowance of the new address's own would let 60 through. What has refilled meanwhile is far less.
	elsewhere := class[0].copyOf()
	again := 0

	for ; again < 60; again++ {
		refused = elsewhere.send(t, http.MethodGet, "/api/v1/session", nil)
		if refused.status != http.StatusOK {
			break
		}
	}

	assert.Equal(t, http.StatusTooManyRequests, refused.status, refused.body)
	assert.Less(t, again, 30)
}
