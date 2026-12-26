// cspell:words gqlgen HTTPSURL vbscript mple

package graphqlapi

import (
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/model"
)

func TestOnlySixDigitsAfterAHashAreAColour(t *testing.T) {
	t.Parallel()

	for _, good := range []string{"#e76624", "#000000", "#ABCDEF"} {
		assert.Empty(t, brokenFormat(model.ConstraintFormatColour, good), good)
	}

	for _, bad := range []string{
		"", "#", "e76624", "#fff", "#e7662", "#e766244", "#e7662g", " #e76624", "#e76624 ", "#e76624\n",
		"red", "rgb(0,0,0)", "#e76624;background:url(x)", "#１２３４５６", "url(#e76624)", "#-12345", "#+12345",
	} {
		assert.Equal(t, "format", brokenFormat(model.ConstraintFormatColour, bad), "%q", bad)
	}
}

func TestOnlyAPlainHTTPSAddressIsALink(t *testing.T) {
	t.Parallel()

	for _, good := range []string{
		"https://example.com", "https://example.com/", "https://drive.google.com/file/d/1a_B-c/view?usp=sharing",
		"https://example.com:8443/a%20b.pdf#page=2", "https://xn--bcher-kva.example/", "https://192.0.2.1/x",
		"https://[2001:db8::1]:443/x", "https://example.com/@name", "https://example.com/?q=a@b",
	} {
		assert.Empty(t, brokenFormat(model.ConstraintFormatHTTPSURL, good), good)
	}

	for _, bad := range []string{
		"", "example.com", "//example.com", "/path", "http://example.com", "HTTPS://example.com",
		"javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:x",
		"file:///etc/passwd", "ftp://example.com", "blob:https://example.com/x", "https:", "https:/example.com",
		"https:example.com", "https://", "https:///path", "https://:443", "https://?q=1", "https://#a",
		"https://user@example.com", "https://user:pass@example.com", "https://@example.com",
		"https://:@example.com", "https://example.com@evil.example", `https://example.com\@evil.example`,
		`https:\\example.com`, `https://evil.example\path`, " https://example.com", "https://example.com ",
		"https://exa mple.com", "https://example.com/a b", "https://example.com/\n", "https://example.com/\t",
		"https://example.com/\x00", "https://bücher.example", "https://example.com/é", "https://ｅxample.com",
		"https://example.com/\u202e", "https://%65xample.com", "https://exa<mple.com", `https://exa"mple.com`,
		"https://example.com:port", "https://[::1", "https://[example.com]",
	} {
		assert.Equal(t, "format", brokenFormat(model.ConstraintFormatHTTPSURL, bad), "%q", bad)
	}
}
