//go:build integration

package postgres_test

import (
	"context"
	"fmt"
	"testing"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// makeCode makes a device code for the person, as their signed-in browser does.
func (db *world) makeCode(t *testing.T, person *identity.Person, code string) error {
	t.Helper()

	link := identity.DeviceLink{ID: uuid.New(), PersonID: person.ID, ExpiresAt: db.now.Add(identity.DeviceLinkLifetime)}

	return db.as(t, *person, func(ctx context.Context, store ports.AppStore) error {
		return store.SaveDeviceLink(ctx, link, hashOf(code))
	})
}

func (db *world) codeWorks(t *testing.T, code string) bool {
	t.Helper()

	hashed := hashOf(code)

	return db.count(t, "select count(*) from courseflow.device_links where code_hash = $1", hashed[:]) == 1
}

func TestANewDeviceCodeEndsTheOneBefore(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	person := db.student(t, "person@example.com")
	other := db.student(t, "other@example.com")

	require.NoError(t, db.makeCode(t, &other, "theirs"))
	require.NoError(t, db.makeCode(t, &person, "first"))
	require.NoError(t, db.makeCode(t, &person, "second"))

	assert.False(t, db.codeWorks(t, "first"))
	assert.True(t, db.codeWorks(t, "second"))
	assert.True(t, db.codeWorks(t, "theirs"), "the code of somebody else stays")
}

func TestOfTwoDeviceCodesMadeAtOnceOneWorks(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	person := db.student(t, "person@example.com")

	for round := range 20 {
		one, two := fmt.Sprintf("one %d", round), fmt.Sprintf("two %d", round)
		first := inBackground(func() error { return db.makeCode(t, &person, one) })
		second := inBackground(func() error { return db.makeCode(t, &person, two) })

		require.NoError(t, <-first)
		require.NoError(t, <-second)
		require.NotEqual(t, db.codeWorks(t, one), db.codeWorks(t, two), "round %d", round)
	}
}
