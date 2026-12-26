package material_test

// cspell:words mple

import (
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/stretchr/testify/assert"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/material"
)

func note() material.Material {
	return material.Material{Kind: material.KindNote, Title: "Paths", Markdown: "# Paths"}
}

func link() material.Material {
	return material.Material{Kind: material.KindPDF, Title: "Slides", URL: "https://example.com/a.pdf"}
}

func TestEachKindTakesItsOwnFields(t *testing.T) {
	t.Parallel()

	with := func(base material.Material, change func(*material.Material)) material.Material {
		change(&base)

		return base
	}

	for name, one := range map[string]struct {
		given material.Material
		want  []material.Fault
	}{
		"note": {note(), nil},
		"link": {link(), nil},
		"note without text": {
			with(note(), func(m *material.Material) { m.Markdown = "" }),
			[]material.Fault{{Field: "markdown", Why: material.WhyMissing}},
		},
		"note with a link": {
			with(note(), func(m *material.Material) { m.URL = "https://example.com" }),
			[]material.Fault{{Field: "url", Why: material.WhyNotTaken}},
		},
		"link without address": {
			with(link(), func(m *material.Material) { m.URL = "" }),
			[]material.Fault{{Field: "url", Why: material.WhyMissing}},
		},
		"link with text": {
			with(link(), func(m *material.Material) { m.Markdown = "x" }),
			[]material.Fault{{Field: "markdown", Why: material.WhyNotTaken}},
		},
		"no kind": {
			with(note(), func(m *material.Material) { m.Kind = "video" }),
			[]material.Fault{{Field: "kind", Why: material.WhyFormat}},
		},
		"no title": {
			with(note(), func(m *material.Material) { m.Title = "  " }),
			[]material.Fault{{Field: "title", Why: material.WhyMissing}},
		},
		"long title": {
			with(note(), func(m *material.Material) { m.Title = strings.Repeat("é", 201) }),
			[]material.Fault{{Field: "title", Why: material.WhyTooLong}},
		},
		"hidden in title": {
			with(note(), func(m *material.Material) { m.Title = "a\u202eb" }),
			[]material.Fault{{Field: "title", Why: material.WhyFormat}},
		},
		"long text": {
			with(note(), func(m *material.Material) { m.Markdown = strings.Repeat("é", 100_001) }),
			[]material.Fault{{Field: "markdown", Why: material.WhyTooLong}},
		},
		"longest text": {
			with(note(), func(m *material.Material) { m.Markdown = strings.Repeat("é", 100_000) }),
			nil,
		},
		"zero character": {
			with(note(), func(m *material.Material) { m.Markdown = "a\x00" }),
			[]material.Fault{{Field: "markdown", Why: material.WhyFormat}},
		},
	} {
		_, faults := material.Check(&one.given)
		assert.Equal(t, one.want, faults, name)
	}
}

func TestTheTitleAndAddressAreTrimmed(t *testing.T) {
	t.Parallel()

	given := link()
	given.Title, given.URL = "  Slides ", " https://example.com/a \n"

	cleaned, faults := material.Check(&given)

	assert.Empty(t, faults)
	assert.Equal(t, "Slides", cleaned.Title)
	assert.Equal(t, "https://example.com/a", cleaned.URL)
}

func TestOnlyPlainHTTPSLinks(t *testing.T) {
	t.Parallel()

	for _, address := range []string{
		"https://example.com", "HTTPS://Example.com/x?y=1#z", "https://drive.google.com/file/d/abc/view",
		"https://[2001:db8::1]:8443/x", "https://xn--mnchen-3ya.example/%C3%A4",
	} {
		assert.True(t, material.IsLink(address), address)
	}

	for _, address := range []string{
		"", "http://example.com", "https:example.com", "https://", "https:///path", "https://:443",
		"https://me@example.com", "https://me:secret@example.com", "https://@example.com", "javascript:alert(1)",
		"data:text/html,x", "//example.com", "example.com", "https://exa mple.com", `https://example.com\@evil.com`,
		"https://example.com/\x00", "https://example.com/\u202e", "https://example.com:port",
		"https://münchen.example", "https://example.com/ä",
	} {
		assert.False(t, material.IsLink(address), address)
	}
}

func TestMovingTakesOnePlace(t *testing.T) {
	t.Parallel()

	first, second, third := uuid.New(), uuid.New(), uuid.New()
	list := []uuid.UUID{first, second, third}

	assert.Equal(t, []uuid.UUID{second, first, third}, material.Move(list, first, material.Down))
	assert.Equal(t, []uuid.UUID{first, third, second}, material.Move(list, third, material.Up))
	assert.Equal(t, list, material.Move(list, first, material.Up))
	assert.Equal(t, list, material.Move(list, third, material.Down))
	assert.Equal(t, list, material.Move(list, uuid.New(), material.Down))
	assert.Equal(t, []uuid.UUID{first, second, third}, list, "what was there is left as it was")
}

func TestDeletedMaterialCanBeBroughtBackForThirtyDays(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, time.December, 25, 0, 0, 0, 0, time.UTC)
	deleted := func(ago time.Duration) *material.Material {
		when := now.Add(-ago)

		return &material.Material{DeletedAt: &when}
	}

	assert.False(t, (&material.Material{}).CanBeRestored(now))
	assert.True(t, deleted(0).CanBeRestored(now))
	assert.True(t, deleted(material.KeepDeleted).CanBeRestored(now))
	assert.False(t, deleted(material.KeepDeleted+time.Second).CanBeRestored(now))
}
