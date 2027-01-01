package store

import (
	"path/filepath"
	"testing"
)

func TestSaveSettingsKeepsAPIKeyWhenBlank(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "state.json"))
	if err != nil {
		t.Fatal(err)
	}
	s.SaveSettings("https://api.example.test", "secret-key", "model-a")
	got := s.SaveSettings("https://api.example.test", "", "model-b")
	if got.APIKey != "secret-key" {
		t.Fatalf("api key was not preserved")
	}
	if got.Model != "model-b" {
		t.Fatalf("model = %q", got.Model)
	}

	reopened, err := Open(s.path)
	if err != nil {
		t.Fatal(err)
	}
	if reopened.Settings().APIKey != "secret-key" {
		t.Fatalf("api key did not persist across reopen")
	}
}

func TestSaveAppSettingsKeepsTocSide(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "state.json"))
	if err != nil {
		t.Fatal(err)
	}
	got := s.SaveAppSettings("zh", "click", true, "right")
	if got.ReaderTocSide != "right" {
		t.Fatalf("readerTocSide = %q", got.ReaderTocSide)
	}
	reopened, err := Open(s.path)
	if err != nil {
		t.Fatal(err)
	}
	if reopened.Settings().ReaderTocSide != "right" {
		t.Fatalf("persisted readerTocSide = %q", reopened.Settings().ReaderTocSide)
	}
}
