package server

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"net/url"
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
	password string
	session  string
}

func New(st *store.Store, webDist string) *Server {
	s := &Server{store: st, agent: agent.NewRunner(st), webDist: webDist, password: os.Getenv("LONGFORM_PASSWORD")}
	if s.password != "" {
		buf := make([]byte, 32)
		if _, err := rand.Read(buf); err == nil {
			s.session = hex.EncodeToString(buf)
		}
	}
	return s
}

func (s *Server) Routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "time": time.Now()})
	})
	mux.HandleFunc("GET /login", s.login)
	mux.HandleFunc("POST /login", s.login)
	mux.HandleFunc("GET /logout", s.logout)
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
	mcpTokenConfigured := os.Getenv("LONGFORM_MCP_TOKEN") != "" || os.Getenv("LONGFORM_PASSWORD") != ""
	mux.Handle("/mcp", mcpAuth(mcpserver.Handler(s.store, mcpTokenConfigured)))
	mux.HandleFunc("/", s.static)
	return withHeaders(s.requireLogin(mux))
}

func (s *Server) authenticated(r *http.Request) bool {
	if s.password == "" {
		return true
	}
	cookie, err := r.Cookie("longform_session")
	return err == nil && s.session != "" && subtle.ConstantTimeCompare([]byte(cookie.Value), []byte(s.session)) == 1
}

func (s *Server) requireLogin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s.password == "" || s.authenticated(r) || r.URL.Path == "/login" || r.URL.Path == "/mcp" || strings.HasPrefix(r.URL.Path, "/assets/") {
			next.ServeHTTP(w, r)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/") {
			writeError(w, http.StatusUnauthorized, "login required")
			return
		}
		http.Redirect(w, r, "/login?next="+url.QueryEscape(r.URL.RequestURI()), http.StatusSeeOther)
	})
}

func (s *Server) login(w http.ResponseWriter, r *http.Request) {
	if s.password == "" {
		http.Redirect(w, r, "/library", http.StatusSeeOther)
		return
	}
	next := r.URL.Query().Get("next")
	message := ""
	if r.Method == http.MethodPost {
		_ = r.ParseForm()
		next = r.Form.Get("next")
		if next == "" || !strings.HasPrefix(next, "/") || strings.HasPrefix(next, "//") {
			next = "/library"
		}
		if subtle.ConstantTimeCompare([]byte(r.Form.Get("password")), []byte(s.password)) == 1 {
			http.SetCookie(w, &http.Cookie{
				Name:     "longform_session",
				Value:    s.session,
				Path:     "/",
				HttpOnly: true,
				SameSite: http.SameSiteLaxMode,
				Secure:   os.Getenv("LONGFORM_SECURE_COOKIE") == "1",
				MaxAge:   60 * 60 * 24 * 30,
			})
			if strings.Contains(r.Header.Get("Accept"), "application/json") {
				writeJSON(w, http.StatusOK, map[string]any{"ok": true, "next": next})
			} else {
				http.Redirect(w, r, next, http.StatusSeeOther)
			}
			return
		}
		if strings.Contains(r.Header.Get("Accept"), "application/json") {
			writeError(w, http.StatusUnauthorized, "incorrect password")
			return
		}
		message = "Incorrect password."
		w.WriteHeader(http.StatusUnauthorized)
	}
	if r.Method == http.MethodGet {
		loginHTML := filepath.Join(s.webDist, "login.html")
		if s.webDist != "" {
			if info, err := os.Stat(loginHTML); err == nil && !info.IsDir() {
				http.ServeFile(w, r, loginHTML)
				return
			}
		}
	}
	if next == "" {
		next = "/library"
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = fmt.Fprintf(w, loginPage, html.EscapeString(message), html.EscapeString(next))
}

func (s *Server) logout(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{Name: "longform_session", Value: "", Path: "/", HttpOnly: true, MaxAge: -1})
	http.Redirect(w, r, "/login", http.StatusSeeOther)
}

const loginPage = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Longform</title>
<style>
:root{font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#17211e;background:#f4f7f4}
body{min-height:100vh;margin:0;display:grid;place-items:center;background:radial-gradient(circle at 20%% 10%%,#dfeee8,transparent 34rem),#f4f7f4}
form{width:min(320px,calc(100vw - 40px));padding:28px;border:1px solid rgb(23 33 30/.08);border-radius:24px;background:rgb(255 255 255/.68);box-shadow:0 18px 50px rgb(24 35 31/.1);backdrop-filter:blur(20px)}
h1{margin:0 0 6px;font-family:Georgia,serif;font-size:28px;font-weight:500}
p{margin:0 0 22px;color:#68756f;font-size:13px}.error{min-height:18px;margin:0 0 10px;color:#9b3f36;font-size:12px}
input,button{width:100%%;box-sizing:border-box;border-radius:13px;font:inherit}input{margin:0 0 10px;padding:12px 13px;border:1px solid rgb(23 33 30/.12);background:rgb(255 255 255/.75);outline:none}input:focus{border-color:#488f81}button{padding:11px 13px;border:0;background:#245f55;color:white;cursor:pointer}
</style>
</head>
<body><form method="post" action="/login">
<h1>Longform</h1><p>Private reading library</p><div class="error">%s</div>
<input type="hidden" name="next" value="%s"><input type="password" name="password" placeholder="Password" autocomplete="current-password" autofocus required><button type="submit">Continue</button>
</form></body></html>`

func withHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "same-origin")
		next.ServeHTTP(w, r)
	})
}

func mcpAuth(next http.Handler) http.Handler {
	token := os.Getenv("LONGFORM_MCP_TOKEN")
	if token == "" {
		token = os.Getenv("LONGFORM_PASSWORD")
	}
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
	writeJSON(w, http.StatusOK, map[string]any{"settings": map[string]any{"language": settings.Language, "readerChrome": settings.ReaderChrome, "readerToc": settings.ReaderToc, "readerTocSide": settings.ReaderTocSide}})
}

func (s *Server) putAppSettings(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Language      string `json:"language"`
		ReaderChrome  string `json:"readerChrome"`
		ReaderToc     bool   `json:"readerToc"`
		ReaderTocSide string `json:"readerTocSide"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	settings := s.store.SaveAppSettings(strings.TrimSpace(req.Language), strings.TrimSpace(req.ReaderChrome), req.ReaderToc, strings.TrimSpace(req.ReaderTocSide))
	writeJSON(w, http.StatusOK, map[string]any{"settings": map[string]any{"language": settings.Language, "readerChrome": settings.ReaderChrome, "readerToc": settings.ReaderToc, "readerTocSide": settings.ReaderTocSide}})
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
