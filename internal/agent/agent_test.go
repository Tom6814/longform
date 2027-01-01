package agent

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Tom6814/longform/internal/store"
)

func TestCleanBlocks(t *testing.T) {
	blocks := CleanBlocks([]store.Block{
		{Type: "paragraph", Text: "  hello  "},
		{Type: "heading", Text: "title", Level: 9},
		{Type: "list", Items: []string{" one ", "", "two"}},
		{Type: "image", URL: "https://example.com/a.png"},
		{Type: "audio", URL: "https://example.com/a.mp3"},
		{Type: "chart", Text: "Themes", Items: []string{"Time|25|10"}, Anchor: "themes"},
		{Type: "unknown", Text: "drop"},
	})
	if len(blocks) != 6 {
		t.Fatalf("got %d blocks, want 6", len(blocks))
	}
	if blocks[1].Level != 2 {
		t.Fatalf("heading level = %d, want 2", blocks[1].Level)
	}
	if len(blocks[2].Items) != 2 {
		t.Fatalf("list items = %d, want 2", len(blocks[2].Items))
	}
}

func TestCountWordsMixedText(t *testing.T) {
	count := CountWords([]store.Block{{Type: "paragraph", Text: "hello world 你好"}})
	if count != 5 {
		t.Fatalf("count = %d, want 5", count)
	}
}

func TestTranslateUsesCompactDictionaryPrompt(t *testing.T) {
	var payload struct {
		Messages []chatMessage `json:"messages"`
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Errorf("decode request: %v", err)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"role":"assistant","content":"adj. 持续的；持久的"}}]}`))
	}))
	defer server.Close()

	st, err := store.Open(filepath.Join(t.TempDir(), "state.json"))
	if err != nil {
		t.Fatal(err)
	}
	st.SaveSettings(server.URL, "test-key", "test-model")
	got, err := NewRunner(st).Translate(context.Background(), "sustained", "sustained reading")
	if err != nil {
		t.Fatal(err)
	}
	if got != "adj. 持续的；持久的" {
		t.Fatalf("translation = %q", got)
	}
	if len(payload.Messages) != 2 || payload.Messages[0].Role != "system" || payload.Messages[1].Role != "user" {
		t.Fatalf("messages = %#v", payload.Messages)
	}
	if !strings.Contains(payload.Messages[0].Content, "adj. 持续的；持久的") || !strings.Contains(payload.Messages[0].Content, "每个词性单独输出一行") || !strings.Contains(payload.Messages[0].Content, "不要输出原文") {
		t.Fatalf("system prompt does not require compact output: %q", payload.Messages[0].Content)
	}
}
