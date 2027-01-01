package agent

import (
	"testing"

	"github.com/Tom6814/longform/internal/store"
)

func TestCleanBlocks(t *testing.T) {
	blocks := CleanBlocks([]store.Block{
		{Type: "paragraph", Text: "  hello  "},
		{Type: "heading", Text: "title", Level: 9},
		{Type: "list", Items: []string{" one ", "", "two"}},
		{Type: "image", URL: "https://example.com/a.png"},
		{Type: "unknown", Text: "drop"},
	})
	if len(blocks) != 4 {
		t.Fatalf("got %d blocks, want 4", len(blocks))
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
