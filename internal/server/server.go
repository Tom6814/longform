package server

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/Tom6814/longform/internal/agent"
	"github.com/Tom6814/longform/internal/mcpserver"
	"github.com/Tom6814/longform/internal/store"
)

type Server struct {
	store    *store.Store
	agent    *agent.Runner
	webDist  string
	apiCache map[string]any
}

func New(st *store.Store, webDist string) *Server {
	return &Server{store: st, agent: agent.NewRunner(st), webDist: webDist}
}

func (s *Server) Routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "time": time.Now()})
	})
	mux.HandleFunc("GET /api/library", s.listLibrary)
	mux.HandleFunc("POST /api/import", s.startImport)
	mux.HandleFunc("GET /api/jobs", s.listJobs)
	mux.HandleFunc("GET /api/jobs/{id}", s.getJob)
	mux.HandleFunc("GET /api/articles/{id}", s.getArticle)
	mux.HandleFunc("PATCH /api/articles/{id}", s.patchArticle)
	mux.HandleFunc("DELETE /api/articles/{id}", s.deleteArticle)
	mux.HandleFunc("POST /api/articles/{id}/progress", s.postProgress)
	mux.HandleFunc("POST /api/translate", s.translate)
	mux.HandleFunc("GET /api/vocabulary", s.listVocabulary)
	mux.HandleFunc("POST /api/vocabulary", s.addVocabulary)
	mux.HandleFunc("GET /api/stats", s.stats)
	mux.HandleFunc("GET /api/settings/ai", s.getAISettings)
	mux.HandleFunc("PUT /api/settings/ai", s.putAISettings)
	mux.HandleFunc("GET /api/settings/app", s.getAppSettings)
	mux.HandleFunc("PUT /api/settings/app", s.putAppSettings)
	mux.Handle("/mcp", mcpAuth(mcpserver.Handler(s.store)))
	mux.HandleFunc("/", s.static)
	return withHeaders(mux)
}

func withHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "same-origin")
		next.ServeHTTP(w, r)
	})
}

func mcpAuth(next http.Handler) http.Handler {
	token := os.Getenv("LONGFORM_MCP_TOKEN")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if token != "" && r.Header.Get("Authorization") != "Bearer "+token {
			writeError(w, http.StatusUnauthorized, "invalid MCP bearer token")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) listLibrary(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"articles": s.store.ListArticles()})
}

func (s *Server) startImport(w http.ResponseWriter, r *http.Request) {
	var req struct {
		URL string `json:"url"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	req.URL = strings.TrimSpace(req.URL)
	if req.URL == "" {
		writeError(w, http.StatusBadRequest, "url is required")
		return
	}
	job := s.store.CreateJob(req.URL)
	writeJSON(w, http.StatusAccepted, map[string]any{"job": job, "message": "queued for an external MCP agent"})
}

func (s *Server) listJobs(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"jobs": s.store.ListJobs(r.URL.Query().Get("status"))})
}

func (s *Server) getJob(w http.ResponseWriter, r *http.Request) {
	job, ok := s.store.GetJob(r.PathValue("id"))
	if !ok {
		writeError(w, http.StatusNotFound, "job not found")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"job": job})
}

func (s *Server) getArticle(w http.ResponseWriter, r *http.Request) {
	a, ok := s.store.GetArticle(r.PathValue("id"))
	if !ok {
		writeError(w, http.StatusNotFound, "article not found")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"article": a})
}

func (s *Server) patchArticle(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Status   string   `json:"status"`
		Progress *float64 `json:"progress"`
		Position string   `json:"position"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	a, ok := s.store.PatchArticle(r.PathValue("id"), func(a *store.Article) {
		if req.Status != "" {
			a.Status = req.Status
		}
		if req.Progress != nil {
			a.Progress = clamp(*req.Progress, 0, 1)
			if a.Progress > 0 && a.Status == "unread" {
				a.Status = "reading"
			}
			if a.Progress >= 0.995 {
				a.Status = "finished"
			}
		}
		if req.Position != "" {
			a.Position = req.Position
		}
		a.LastReadAt = time.Now()
	})
	if !ok {
		writeError(w, http.StatusNotFound, "article not found")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"article": a})
}

func (s *Server) deleteArticle(w http.ResponseWriter, r *http.Request) {
	if !s.store.DeleteArticle(r.PathValue("id")) {
		writeError(w, http.StatusNotFound, "article not found")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) postProgress(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Progress     float64 `json:"progress"`
		Position     string  `json:"position"`
		DeltaSeconds int64   `json:"deltaSeconds"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	a, ok := s.store.PatchArticle(r.PathValue("id"), func(a *store.Article) {
		a.Progress = clamp(req.Progress, 0, 1)
		a.Position = req.Position
		if req.DeltaSeconds > 0 && req.DeltaSeconds < 600 {
			a.ReadingSecond += req.DeltaSeconds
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
		writeError(w, http.StatusNotFound, "article not found")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"article": a})
}

func (s *Server) translate(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Text    string `json:"text"`
		Context string `json:"context"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if strings.TrimSpace(req.Text) == "" {
		writeError(w, http.StatusBadRequest, "text is required")
		return
	}
	meaning, err := s.agent.Translate(r.Context(), req.Text, req.Context)
	if err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"meaning": meaning})
}

func (s *Server) listVocabulary(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"vocabulary": s.store.ListVocabulary()})
}

func (s *Server) addVocabulary(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Term      string `json:"term"`
		Meaning   string `json:"meaning"`
		Context   string `json:"context"`
		ArticleID string `json:"articleId"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if strings.TrimSpace(req.Term) == "" {
		writeError(w, http.StatusBadRequest, "term is required")
		return
	}
	v := s.store.AddVocabulary(strings.TrimSpace(req.Term), strings.TrimSpace(req.Meaning), strings.TrimSpace(req.Context), req.ArticleID)
	writeJSON(w, http.StatusCreated, map[string]any{"item": v})
}

func (s *Server) stats(w http.ResponseWriter, r *http.Request) {
	articles := s.store.ListArticles()
	vocab := s.store.ListVocabulary()
	var totalWords, wordsRead, readingSeconds int
	var reading, finished int
	for _, a := range articles {
		totalWords += a.WordCount
		wordsRead += int(float64(a.WordCount) * a.Progress)
		readingSeconds += int(a.ReadingSecond)
		if a.Status == "reading" {
			reading++
		}
		if a.Status == "finished" {
			finished++
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"stats": map[string]any{
		"articleCount":    len(articles),
		"readingCount":    reading,
		"finishedCount":   finished,
		"totalWords":      totalWords,
		"wordsRead":       wordsRead,
		"readingMinutes":  readingSeconds / 60,
		"vocabularyCount": len(vocab),
	}})
}

func (s *Server) getAISettings(w http.ResponseWriter, r *http.Request) {
	settings := s.store.Settings()
	settings.APIKey = ""
	writeJSON(w, http.StatusOK, map[string]any{"settings": settings})
}

func (s *Server) putAISettings(w http.ResponseWriter, r *http.Request) {
	var req struct {
		BaseURL string `json:"baseUrl"`
		APIKey  string `json:"apiKey"`
		Model   string `json:"model"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	settings := s.store.SaveSettings(strings.TrimSpace(req.BaseURL), strings.TrimSpace(req.APIKey), strings.TrimSpace(req.Model))
	settings.APIKey = ""
	writeJSON(w, http.StatusOK, map[string]any{"settings": settings})
}

func (s *Server) getAppSettings(w http.ResponseWriter, r *http.Request) {
	settings := s.store.Settings()
	writeJSON(w, http.StatusOK, map[string]any{"settings": map[string]any{"language": settings.Language, "readerChrome": settings.ReaderChrome, "readerToc": settings.ReaderToc}})
}

func (s *Server) putAppSettings(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Language     string `json:"language"`
		ReaderChrome string `json:"readerChrome"`
		ReaderToc    bool   `json:"readerToc"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	settings := s.store.SaveAppSettings(strings.TrimSpace(req.Language), strings.TrimSpace(req.ReaderChrome), req.ReaderToc)
	writeJSON(w, http.StatusOK, map[string]any{"settings": map[string]any{"language": settings.Language, "readerChrome": settings.ReaderChrome, "readerToc": settings.ReaderToc}})
}

func (s *Server) static(w http.ResponseWriter, r *http.Request) {
	if strings.HasPrefix(r.URL.Path, "/api/") {
		writeError(w, http.StatusNotFound, "not found")
		return
	}
	path := filepath.Clean(strings.TrimPrefix(r.URL.Path, "/"))
	if path == "." || strings.HasPrefix(path, "..") {
		path = "index.html"
	}
	full := filepath.Join(s.webDist, path)
	if st, err := os.Stat(full); err == nil && !st.IsDir() {
		http.ServeFile(w, r, full)
		return
	}
	http.ServeFile(w, r, filepath.Join(s.webDist, "index.html"))
}

func decodeJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	defer r.Body.Close()
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json: "+err.Error())
		return false
	}
	return true
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]any{"error": message})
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
