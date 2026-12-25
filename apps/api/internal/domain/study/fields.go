package study

// Fields says which of the optional fields a type of resource has: the old app's TYPE_FIELDS.
type Fields struct {
	URL       bool
	FileName  bool
	Minutes   bool
	Chapter   bool
	Pages     bool
	Questions bool
}

// Fields returns them, and false for a type that there is not.
func (t ResourceType) Fields() (Fields, bool) {
	var fields Fields

	switch t {
	case ResourceVideo:
		fields = Fields{URL: true, Minutes: true}
	case ResourcePlaylist:
		fields = Fields{URL: true}
	case ResourceBook:
		fields = Fields{URL: true, FileName: true, Minutes: true, Chapter: true, Pages: true}
	case ResourceReading, ResourcePDF:
		fields = Fields{URL: true, FileName: true, Minutes: true, Pages: true}
	case ResourceQuestions:
		fields = Fields{URL: true, FileName: true, Minutes: true, Questions: true}
	case ResourceRevision:
		fields = Fields{Minutes: true}
	case ResourceCustom:
		fields = Fields{URL: true, FileName: true, Minutes: true}
	default:
		return fields, false
	}

	return fields, true
}

// Beyond names the fields that are in f and not in allowed.
func (f Fields) Beyond(allowed Fields) []string {
	var names []string

	for _, one := range []struct {
		name         string
		set, allowed bool
	}{
		{"url", f.URL, allowed.URL},
		{"fileName", f.FileName, allowed.FileName},
		{"minutes", f.Minutes, allowed.Minutes},
		{"chapter", f.Chapter, allowed.Chapter},
		{"pages", f.Pages, allowed.Pages},
		{"questions", f.Questions, allowed.Questions},
	} {
		if one.set && !one.allowed {
			names = append(names, one.name)
		}
	}

	return names
}
