package store

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"

	"github.com/google/uuid"
)

type Block struct {
	Type     string     `json:"type"`
	Text     string     `json:"text,omitempty"`
	Level    int        `json:"level,omitempty"`
	Items    []string   `json:"items,omitempty"`
	Rows     [][]string `json:"rows,omitempty"`
	URL      string     `json:"url,omitempty"`
	Alt      string     `json:"alt,omitempty"`
	Caption  string     `json:"caption,omitempty"`
	Language string     `json:"language,omitempty"`
	Variant  string     `json:"variant,omitempty"`
	Anchor   string     `json:"anchor,omitempty"`
}

type Article struct {
	ID            string    `json:"id"`
	URL           string    `json:"url"`
	FinalURL      string    `json:"finalUrl,omitempty"`
	Title         string    `json:"title"`
	Author        string    `json:"author,omitempty"`
	SiteName      string    `json:"siteName,omitempty"`
	PublishedAt   string    `json:"publishedAt,omitempty"`
	Excerpt       string    `json:"excerpt,omitempty"`
	Language      string    `json:"language,omitempty"`
	CoverImage    string    `json:"coverImage,omitempty"`
	Blocks        []Block   `json:"blocks"`
	WordCount     int       `json:"wordCount"`
	Status        string    `json:"status"`
	Progress      float64   `json:"progress"`
	Position      string    `json:"position,omitempty"`
	ReadingSecond int64     `json:"readingSeconds"`
	ImportJobID   string    `json:"importJobId,omitempty"`
	CreatedAt     time.Time `json:"createdAt"`
	UpdatedAt     time.Time `json:"updatedAt"`
	LastReadAt    time.Time `json:"lastReadAt,omitempty"`
}

type ImportJob struct {
	ID        string    `json:"id"`
	URL       string    `json:"url"`
	Status    string    `json:"status"`
	Error     string    `json:"error,omitempty"`
	ArticleID string    `json:"articleId,omitempty"`
	Logs      []string  `json:"logs"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

type VocabularyItem struct {
	ID          string    `json:"id"`
	Term        string    `json:"term"`
	Meaning     string    `json:"meaning"`
	Context     string    `json:"context,omitempty"`
	ArticleID   string    `json:"articleId,omitempty"`
	Status      string    `json:"status"`
	ReviewCount int       `json:"reviewCount"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

type AISettings struct {
	BaseURL       string `json:"baseUrl"`
	APIKey        string `json:"apiKey,omitempty"`
	Model         string `json:"model"`
	HasKey        bool   `json:"hasKey"`
	Language      string `json:"language"`
	ReaderChrome  string `json:"readerChrome"`
	ReaderToc     bool   `json:"readerToc"`
	ReaderTocSide string `json:"readerTocSide"`
}

type stateFile struct {
	Articles   []Article        `json:"articles"`
	Jobs       []ImportJob      `json:"jobs"`
	Vocabulary []VocabularyItem `json:"vocabulary"`
	Settings   AISettings       `json:"settings"`
}

type Store struct {
	path string
	mu   sync.RWMutex
	data stateFile
}

func Open(path string) (*Store, error) {
	s := &Store{path: path}
	s.data.Settings = AISettings{BaseURL: "https://api.openai.com/v1", Model: "gpt-4.1-mini", Language: "en", ReaderChrome: "click", ReaderToc: true, ReaderTocSide: "left"}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	b, err := os.ReadFile(path)
	if err == nil && len(b) > 0 {
		if err := json.Unmarshal(b, &s.data); err != nil {
			return nil, fmt.Errorf("decode state: %w", err)
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	return s, nil
}

func (s *Store) saveLocked() error {
	tmp := s.path + ".tmp"
	b, err := json.MarshalIndent(s.data, "", "  ")
	if err != nil {
		return err
	}
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

func (s *Store) ListArticles() []Article {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := append([]Article(nil), s.data.Articles...)
	sort.Slice(out, func(i, j int) bool { return out[i].UpdatedAt.After(out[j].UpdatedAt) })
	return out
}

func (s *Store) GetArticle(id string) (Article, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, a := range s.data.Articles {
		if a.ID == id {
			return a, true
		}
	}
	return Article{}, false
}

func (s *Store) UpsertArticle(a Article) Article {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	if a.ID == "" {
		a.ID = uuid.NewString()
		a.CreatedAt = now
	}
	if a.Status == "" {
		a.Status = "unread"
	}
	a.UpdatedAt = now
	for i := range s.data.Articles {
		if s.data.Articles[i].ID == a.ID {
			s.data.Articles[i] = a
			_ = s.saveLocked()
			return a
		}
	}
	s.data.Articles = append(s.data.Articles, a)
	_ = s.saveLocked()
	return a
}

func (s *Store) PatchArticle(id string, patch func(*Article)) (Article, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Articles {
		if s.data.Articles[i].ID == id {
			patch(&s.data.Articles[i])
			s.data.Articles[i].UpdatedAt = time.Now()
			_ = s.saveLocked()
			return s.data.Articles[i], true
		}
	}
	return Article{}, false
}

func (s *Store) DeleteArticle(id string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Articles {
		if s.data.Articles[i].ID == id {
			s.data.Articles = append(s.data.Articles[:i], s.data.Articles[i+1:]...)
			_ = s.saveLocked()
			return true
		}
	}
	return false
}

func (s *Store) CreateJob(url string) ImportJob {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	j := ImportJob{ID: uuid.NewString(), URL: url, Status: "queued", Logs: []string{"任务已创建"}, CreatedAt: now, UpdatedAt: now}
	s.data.Jobs = append(s.data.Jobs, j)
	_ = s.saveLocked()
	return j
}

func (s *Store) UpdateJob(id string, update func(*ImportJob)) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Jobs {
		if s.data.Jobs[i].ID == id {
			update(&s.data.Jobs[i])
			s.data.Jobs[i].UpdatedAt = time.Now()
			_ = s.saveLocked()
			return
		}
	}
}

func (s *Store) GetJob(id string) (ImportJob, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, j := range s.data.Jobs {
		if j.ID == id {
			return j, true
		}
	}
	return ImportJob{}, false
}

func (s *Store) ListJobs(status string) []ImportJob {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]ImportJob, 0, len(s.data.Jobs))
	for _, j := range s.data.Jobs {
		if status == "" || j.Status == status {
			out = append(out, j)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt.Before(out[j].CreatedAt) })
	return out
}

func (s *Store) AddVocabulary(term, meaning, context, articleID string) VocabularyItem {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	v := VocabularyItem{ID: uuid.NewString(), Term: term, Meaning: meaning, Context: context, ArticleID: articleID, Status: "new", CreatedAt: now, UpdatedAt: now}
	s.data.Vocabulary = append(s.data.Vocabulary, v)
	_ = s.saveLocked()
	return v
}

func (s *Store) ListVocabulary() []VocabularyItem {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := append([]VocabularyItem(nil), s.data.Vocabulary...)
	sort.Slice(out, func(i, j int) bool { return out[i].UpdatedAt.After(out[j].UpdatedAt) })
	return out
}

func (s *Store) Settings() AISettings {
	s.mu.RLock()
	defer s.mu.RUnlock()
	v := s.data.Settings
	v.HasKey = v.APIKey != ""
	if v.Language != "zh" {
		v.Language = "en"
	}
	if v.ReaderChrome != "move" {
		v.ReaderChrome = "click"
	}
	if v.ReaderTocSide != "right" {
		v.ReaderTocSide = "left"
	}
	return v
}

func (s *Store) SaveAppSettings(language, readerChrome string, readerToc bool, readerTocSide string) AISettings {
	s.mu.Lock()
	defer s.mu.Unlock()
	if language != "zh" {
		language = "en"
	}
	if readerChrome != "move" {
		readerChrome = "click"
	}
	if readerTocSide != "right" {
		readerTocSide = "left"
	}
	s.data.Settings.Language = language
	s.data.Settings.ReaderChrome = readerChrome
	s.data.Settings.ReaderToc = readerToc
	s.data.Settings.ReaderTocSide = readerTocSide
	_ = s.saveLocked()
	v := s.data.Settings
	v.HasKey = v.APIKey != ""
	return v
}

func (s *Store) SaveSettings(baseURL, apiKey, model string) AISettings {
	s.mu.Lock()
	defer s.mu.Unlock()
	if baseURL != "" {
		s.data.Settings.BaseURL = baseURL
	}
	if model != "" {
		s.data.Settings.Model = model
	}
	if apiKey != "" {
		s.data.Settings.APIKey = apiKey
	}
	_ = s.saveLocked()
	v := s.data.Settings
	v.HasKey = v.APIKey != ""
	return v
}
