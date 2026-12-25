// cspell:words systèmes mes

package access_test

// cspell:words ऑपरेटि

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
)

func TestAnIdIsMadeFromTheName(t *testing.T) {
	t.Parallel()

	long := strings.Repeat("a", 35) + " and more"

	for name, one := range map[string]struct {
		text  string
		taken []string
		want  string
	}{
		"plain":        {"Operating Systems", nil, "operating_systems"},
		"signs":        {"  C++ & You!  ", nil, "c_you"},
		"not ASCII":    {"Les Systèmes", nil, "les_syst_mes"},
		"nothing left": {"ऑपरेटिंग", nil, "course"},
		"taken":        {"OS", []string{"os"}, "os_2"},
		"taken twice":  {"OS", []string{"os", "os_2"}, "os_3"},
		"nothing left and taken": {
			"!!", []string{"course"}, "course_2",
		},
		"cut":           {long, nil, strings.Repeat("a", 35)},
		"cut and taken": {strings.Repeat("a", 40), []string{strings.Repeat("a", 36)}, strings.Repeat("a", 34) + "_2"},
	} {
		assert.Equal(t, one.want, access.NewID(one.text, "course", one.taken), name)
	}
}

func TestANewSubjectTakesTheColourUsedLeast(t *testing.T) {
	t.Parallel()

	with := func(slots ...int) []access.Subject {
		subjects := make([]access.Subject, 0, len(slots))
		for _, slot := range slots {
			subjects = append(subjects, access.Subject{Slot: slot})
		}

		return subjects
	}

	assert.Equal(t, 0, access.NextSlot(nil))
	assert.Equal(t, 5, access.NextSlot(with(0, 1, 2, 3, 4)))
	assert.Equal(t, 1, access.NextSlot(with(0, 2, 3)))
	assert.Equal(t, 0, access.NextSlot(with(0, 1, 2, 3, 4, 5, 6, 7)))
	assert.Equal(t, 2, access.NextSlot(with(0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 3)))
}
