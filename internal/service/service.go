package service

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/Tom6814/longform/internal/agent"
	"github.com/Tom6814/longform/internal/store"
)

// Longform is the typed service called by the MyGo frontend.
type Longform struct {
	store *store.Store
	agent *agent.Runner
}

func New(st *store.Store) *Longform {
	return &Longform{store: st, agent: agent.NewRunner(st)}
}

type UpdateArticleInput struct {
	Status   string   `json:"status,omitempty"`
	Progress *float64 `json:"progress,omitempty"`
	Position string   `json:"position,omitempty"`
}

type ProgressInput struct {
	Progress     float64 `json:"progress"`
	Position     string  `json:"position,omitempty"`
	DeltaSeconds int64   `json:"deltaSeconds,omitempty"`
}

type TranslateInput struct {
	Text    string `json:"text"`
	Context string `json:"context,omitempty"`
}

type VocabularyInput struct {
	Term      string `json:"term"`
	Meaning   string `json:"meaning,omitempty"`
	Context   string `json:"context,omitempty"`
	ArticleID string `json:"articleId,omitempty"`
}

type AISettingsInput struct {
	BaseURL string `json:"baseUrl,omitempty"`
	APIKey  string `json:"apiKey,omitempty"`
	Model   string `json:"model,omitempty"`
}

type AppSettings struct {
	Language      string `json:"language"`
	ReaderChrome  string `json:"readerChrome"`
	ReaderToc     bool   `json:"readerToc"`
	ReaderTocSide string `json:"readerTocSide"`
}

type Stats struct {
	ArticleCount    int `json:"articleCount"`
	ReadingCount    int `json:"readingCount"`
	FinishedCount   int `json:"finishedCount"`
	TotalWords      int `json:"totalWords"`
	WordsRead       int `json:"wordsRead"`
	ReadingMinutes  int `json:"readingMinutes"`
	VocabularyCount int `json:"vocabularyCount"`
}

// Library returns all articles, recently updated first.
func (s *Longform) Library() []store.Article {
	return s.store.ListArticles()
}

// Jobs returns import requests, oldest first. status may be empty, queued, running, completed, or failed.
func (s *Longform) Jobs(status string) []store.ImportJob {
	return s.store.ListJobs(status)
}

// Job returns one import request.
func (s *Longform) Job(id string) (store.ImportJob, error) {
	job, ok := s.store.GetJob(id)
	if !ok {
		return store.ImportJob{}, errors.New("job not found")
	}
	return job, nil
}

// CreateImport queues a URL for an external MCP agent.
func (s *Longform) CreateImport(url string) (store.ImportJob, error) {
	url = strings.TrimSpace(url)
	if url == "" {
		return store.ImportJob{}, errors.New("url is required")
	}
	return s.store.CreateJob(url), nil
}

// Article returns one article with all content blocks.
func (s *Longform) Article(id string) (store.Article, error) {
	article, ok := s.store.GetArticle(id)
	if !ok {
		return store.Article{}, errors.New("article not found")
	}
	return article, nil
}

// UpdateArticle updates reading status, progress, or position.
func (s *Longform) UpdateArticle(id string, in UpdateArticleInput) (store.Article, error) {
	article, ok := s.store.PatchArticle(id, func(a *store.Article) {
		if in.Status != "" {
			a.Status = in.Status
		}
		if in.Progress != nil {
			a.Progress = clamp(*in.Progress, 0, 1)
			if a.Progress > 0 && a.Status == "unread" {
				a.Status = "reading"
			}
			if a.Progress >= 0.995 {
				a.Status = "finished"
			}
		}
		if in.Position != "" {
			a.Position = in.Position
		}
		a.LastReadAt = time.Now()
	})
	if !ok {
		return store.Article{}, errors.New("article not found")
	}
	return article, nil
}

// DeleteArticle removes one article.
func (s *Longform) DeleteArticle(id string) error {
	if !s.store.DeleteArticle(id) {
		return errors.New("article not found")
	}
	return nil
}

// SaveProgress stores scroll progress and adds reading time.
func (s *Longform) SaveProgress(id string, in ProgressInput) (store.Article, error) {
	article, ok := s.store.PatchArticle(id, func(a *store.Article) {
		a.Progress = clamp(in.Progress, 0, 1)
		a.Position = in.Position
		if in.DeltaSeconds > 0 && in.DeltaSeconds < 600 {
			a.ReadingSecond += in.DeltaSeconds
		}
		if a.Progress > 0 && a.Status == "unread" {
			a.Status = "reading"
		}
		if a.Progress >= 0.995 {
			a.Status = "finished"
		}
		a.LastReadAt = time.Now()
	})
	if !ok {
		return store.Article{}, errors.New("article not found")
	}
	return article, nil
}

// Translate translates selected English text into Chinese with the configured chat API.
func (s *Longform) Translate(ctx context.Context, in TranslateInput) (string, error) {
	if strings.TrimSpace(in.Text) == "" {
		return "", errors.New("text is required")
	}
	return s.agent.Translate(ctx, in.Text, in.Context)
}

// Vocabulary returns Words Book entries.
func (s *Longform) Vocabulary() []store.VocabularyItem {
	return s.store.ListVocabulary()
}

// AddVocabulary adds a word, phrase, or sentence to the Words Book.
func (s *Longform) AddVocabulary(in VocabularyInput) (store.VocabularyItem, error) {
	if strings.TrimSpace(in.Term) == "" {
		return store.VocabularyItem{}, errors.New("term is required")
	}
	return s.store.AddVocabulary(strings.TrimSpace(in.Term), strings.TrimSpace(in.Meaning), strings.TrimSpace(in.Context), in.ArticleID), nil
}

// Stats returns reading statistics.
func (s *Longform) Stats() Stats {
	articles := s.store.ListArticles()
	vocab := s.store.ListVocabulary()
	var out Stats
	out.ArticleCount = len(articles)
	out.VocabularyCount = len(vocab)
	for _, a := range articles {
		out.TotalWords += a.WordCount
		out.WordsRead += int(float64(a.WordCount) * a.Progress)
		out.ReadingMinutes += int(a.ReadingSecond) / 60
		if a.Status == "reading" {
			out.ReadingCount++
		}
		if a.Status == "finished" {
			out.FinishedCount++
		}
	}
	return out
}

// AISettings returns the translation API configuration without the API key.
func (s *Longform) AISettings() store.AISettings {
	settings := s.store.Settings()
	settings.APIKey = ""
	return settings
}

// SaveAISettings saves the translation API configuration. An empty API key keeps the current key.
func (s *Longform) SaveAISettings(in AISettingsInput) store.AISettings {
	settings := s.store.SaveSettings(strings.TrimSpace(in.BaseURL), strings.TrimSpace(in.APIKey), strings.TrimSpace(in.Model))
	settings.APIKey = ""
	return settings
}

// AppSettings returns server-side interface preferences.
func (s *Longform) AppSettings() AppSettings {
	settings := s.store.Settings()
	return AppSettings{Language: settings.Language, ReaderChrome: settings.ReaderChrome, ReaderToc: settings.ReaderToc, ReaderTocSide: settings.ReaderTocSide}
}

// SaveAppSettings saves server-side interface preferences.
func (s *Longform) SaveAppSettings(in AppSettings) AppSettings {
	settings := s.store.SaveAppSettings(strings.TrimSpace(in.Language), strings.TrimSpace(in.ReaderChrome), in.ReaderToc, strings.TrimSpace(in.ReaderTocSide))
	return AppSettings{Language: settings.Language, ReaderChrome: settings.ReaderChrome, ReaderToc: settings.ReaderToc, ReaderTocSide: settings.ReaderTocSide}
}

func clamp(v, lo, hi float64) float64 {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}
