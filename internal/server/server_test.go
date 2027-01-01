package server

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Tom6814/longform/internal/store"
)

func TestPasswordLoginFlow(t *testing.T) {
	t.Setenv("LONGFORM_PASSWORD", "test-password")
	t.Setenv("LONGFORM_SECURE_COOKIE", "")
	st, err := store.Open(filepath.Join(t.TempDir(), "state.json"))
	if err != nil {
		t.Fatal(err)
	}
	handler := New(st, t.TempDir()).Routes()

	unauthenticated := httptest.NewRecorder()
	handler.ServeHTTP(unauthenticated, httptest.NewRequest(http.MethodGet, "/library", nil))
	if unauthenticated.Code != http.StatusSeeOther || !strings.HasPrefix(unauthenticated.Header().Get("Location"), "/login?next=") {
		t.Fatalf("library redirect = %d %q", unauthenticated.Code, unauthenticated.Header().Get("Location"))
	}

	apiDenied := httptest.NewRecorder()
	handler.ServeHTTP(apiDenied, httptest.NewRequest(http.MethodGet, "/api/library", nil))
	if apiDenied.Code != http.StatusUnauthorized {
		t.Fatalf("api status = %d", apiDenied.Code)
	}

	form := url.Values{"password": {"wrong"}, "next": {"/library"}}
	wrong := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/login", strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	handler.ServeHTTP(wrong, req)
	if wrong.Code != http.StatusUnauthorized {
		t.Fatalf("wrong password status = %d", wrong.Code)
	}

	form.Set("password", "test-password")
	loggedIn := httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/login", strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	handler.ServeHTTP(loggedIn, req)
	if loggedIn.Code != http.StatusSeeOther || loggedIn.Header().Get("Location") != "/library" {
		t.Fatalf("login redirect = %d %q", loggedIn.Code, loggedIn.Header().Get("Location"))
	}
	cookies := loggedIn.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name != "longform_session" || cookies[0].Value == "" {
		t.Fatalf("cookies = %#v", cookies)
	}

	authorized := httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/api/library", nil)
	req.AddCookie(cookies[0])
	handler.ServeHTTP(authorized, req)
	if authorized.Code != http.StatusOK {
		t.Fatalf("authorized api status = %d", authorized.Code)
	}

	asset := httptest.NewRecorder()
	handler.ServeHTTP(asset, httptest.NewRequest(http.MethodGet, "/assets/login.js", nil))
	if asset.Code == http.StatusSeeOther {
		t.Fatalf("login assets must be available before authentication")
	}

	jsonForm := url.Values{"password": {"test-password"}, "next": {"/words"}}
	jsonLogin := httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/login", strings.NewReader(jsonForm.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	handler.ServeHTTP(jsonLogin, req)
	if jsonLogin.Code != http.StatusOK || !strings.Contains(jsonLogin.Body.String(), "\"/words\"") {
		t.Fatalf("json login = %d %s", jsonLogin.Code, jsonLogin.Body.String())
	}
}
