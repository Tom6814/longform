package agent

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/chromedp/chromedp"
	readability "github.com/go-shiori/go-readability"

	"github.com/Tom6814/longform/internal/store"
)

type Runner struct {
	store  *store.Store
	client *http.Client
}

func NewRunner(st *store.Store) *Runner {
	return &Runner{store: st, client: &http.Client{Timeout: 45 * time.Second}}
}

type chatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type chatResponse struct {
	Choices []struct {
		Message chatMessage `json:"message"`
	} `json:"choices"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error,omitempty"`
}

func (r *Runner) Translate(ctx context.Context, text, contextText string) (string, error) {
	settings := r.settings()
	if settings.APIKey == "" {
		return "", errors.New("还没有配置 AI API Key")
	}
	systemPrompt := "你是英语阅读词典助手。输出必须极简。如果选中内容是英文单词或短语，只输出词性缩写 + `. ` + 中文释义，例如 `adj. 持续的；持久的`。如果有多个词性，每个词性单独输出一行，每行都按这个格式；同一词性最多两个义项，以语境优先。不要输出原文、音标、例句、解释、引号或寒暄。词性用 n. v. adj. adv. prep. conj. pron. num. phrase.；短语无法确定单一词性时用 phrase.。如果选中内容是完整句子或长段英文，只输出自然中文译文，不加任何说明。"
	userPrompt := "语境：\n" + trim(contextText, 1200) + "\n\n选中内容：\n" + trim(text, 1200)
	msg, err := r.chat(ctx, settings, []chatMessage{{Role: "system", Content: systemPrompt}, {Role: "user", Content: userPrompt}})
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(msg.Content), nil
}

func (r *Runner) settings() store.AISettings {
	s := r.store.Settings()
	if s.BaseURL == "" {
		s.BaseURL = getenv("OPENAI_BASE_URL", "https://api.openai.com/v1")
	}
	if s.Model == "" {
		s.Model = getenv("OPENAI_MODEL", "gpt-4.1-mini")
	}
	if s.APIKey == "" {
		s.APIKey = os.Getenv("OPENAI_API_KEY")
	}
	return s
}

func (r *Runner) chat(ctx context.Context, settings store.AISettings, messages []chatMessage) (chatMessage, error) {
	payload := map[string]any{
		"model":       settings.Model,
		"messages":    messages,
		"temperature": 0.2,
	}
	body, _ := json.Marshal(payload)
	endpoint := strings.TrimRight(settings.BaseURL, "/") + "/chat/completions"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return chatMessage{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+settings.APIKey)
	resp, err := r.client.Do(req)
	if err != nil {
		return chatMessage{}, fmt.Errorf("AI API 请求失败: %w", err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if resp.StatusCode >= 300 {
		return chatMessage{}, fmt.Errorf("AI API 返回 %s: %s", resp.Status, trim(string(b), 500))
	}
	var out chatResponse
	if err := json.Unmarshal(b, &out); err != nil {
		return chatMessage{}, fmt.Errorf("AI API 响应解析失败: %w", err)
	}
	if out.Error != nil {
		return chatMessage{}, errors.New(out.Error.Message)
	}
	if len(out.Choices) == 0 {
		return chatMessage{}, errors.New("AI API 没有返回 choices")
	}
	return out.Choices[0].Message, nil
}

func FetchPage(rawURL string) map[string]any {
	return fetchReadable(rawURL)
}

func RenderPage(ctx context.Context, rawURL string) map[string]any {
	return renderReadable(ctx, rawURL)
}

func fetchReadable(rawURL string) map[string]any {
	parsed, err := validatePublicURL(rawURL)
	if err != nil {
		return map[string]any{"error": err.Error()}
	}
	req, err := http.NewRequest(http.MethodGet, rawURL, nil)
	if err != nil {
		return map[string]any{"error": err.Error()}
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36")
	client := &http.Client{Timeout: 25 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return map[string]any{"error": err.Error()}
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return map[string]any{"error": err.Error()}
	}
	art, readErr := readability.FromReader(bytes.NewReader(b), parsed)
	out := map[string]any{
		"status":        resp.StatusCode,
		"finalUrl":      resp.Request.URL.String(),
		"contentType":   resp.Header.Get("Content-Type"),
		"htmlExcerpt":   trim(string(b), 5000),
		"htmlTruncated": len(string(b)) > 5000,
	}
	if readErr == nil {
		out["title"] = art.Title
		out["byline"] = art.Byline
		out["siteName"] = art.SiteName
		out["excerpt"] = art.Excerpt
		out["image"] = art.Image
		out["text"] = trim(art.TextContent, 28000)
		out["textTruncated"] = len(art.TextContent) > 28000
		out["readableHTML"] = trim(art.Content, 16000)
	} else {
		out["readabilityError"] = readErr.Error()
	}
	return out
}

func renderReadable(ctx context.Context, rawURL string) map[string]any {
	parsed, err := validatePublicURL(rawURL)
	if err != nil {
		return map[string]any{"error": err.Error()}
	}
	chromePath := os.Getenv("CHROME_BIN")
	if chromePath == "" {
		chromePath = "google-chrome"
	}
	opts := append(chromedp.DefaultExecAllocatorOptions[:],
		chromedp.ExecPath(chromePath),
		chromedp.Flag("no-sandbox", true),
		chromedp.Flag("disable-dev-shm-usage", true),
		chromedp.Flag("disable-gpu", true),
	)
	allocCtx, cancelAlloc := chromedp.NewExecAllocator(ctx, opts...)
	defer cancelAlloc()
	browserCtx, cancelBrowser := chromedp.NewContext(allocCtx)
	defer cancelBrowser()
	runCtx, cancel := context.WithTimeout(browserCtx, 35*time.Second)
	defer cancel()

	if _, err = chromedp.Run(runCtx, chromedp.Navigate(rawURL)); err != nil {
		return map[string]any{"error": "render navigation failed: " + err.Error()}
	}
	if _, err = chromedp.Run(runCtx, chromedp.WaitReady(chromedp.CSS("body"))); err != nil {
		return map[string]any{"error": "render wait failed: " + err.Error()}
	}
	if _, err = chromedp.Run(runCtx, chromedp.Sleep(2500*time.Millisecond)); err != nil {
		return map[string]any{"error": "render settle failed: " + err.Error()}
	}
	title, err := chromedp.Run(runCtx, chromedp.Title())
	if err != nil {
		return map[string]any{"error": "render title failed: " + err.Error()}
	}
	finalURL, err := chromedp.Run(runCtx, chromedp.Location())
	if err != nil {
		return map[string]any{"error": "render location failed: " + err.Error()}
	}
	html, err := chromedp.Run(runCtx, chromedp.OuterHTML(chromedp.CSS("html")))
	if err != nil {
		return map[string]any{"error": "render html failed: " + err.Error()}
	}
	bodyText, err := chromedp.Run(runCtx, chromedp.Evaluate[string](`document.body ? document.body.innerText : ""`))
	if err != nil {
		return map[string]any{"error": "render text failed: " + err.Error()}
	}
	out := map[string]any{
		"finalUrl":     finalURL,
		"browserTitle": title,
		"bodyText":     trim(bodyText, 28000),
		"htmlExcerpt":  trim(html, 5000),
	}
	art, readErr := readability.FromReader(strings.NewReader(html), parsed)
	if readErr == nil {
		out["title"] = art.Title
		out["byline"] = art.Byline
		out["siteName"] = art.SiteName
		out["excerpt"] = art.Excerpt
		out["image"] = art.Image
		out["text"] = trim(art.TextContent, 28000)
		out["readableHTML"] = trim(art.Content, 16000)
	} else {
		out["readabilityError"] = readErr.Error()
	}
	return out
}

func CleanBlocks(in []store.Block) []store.Block {
	out := make([]store.Block, 0, len(in))
	for _, b := range in {
		b.Type = strings.ToLower(strings.TrimSpace(b.Type))
		b.Text = strings.TrimSpace(b.Text)
		if b.Type == "divider" {
			out = append(out, store.Block{Type: "divider"})
			continue
		}
		switch b.Type {
		case "heading", "paragraph", "quote", "code", "math":
			if b.Text != "" {
				if b.Type == "heading" && (b.Level < 1 || b.Level > 4) {
					b.Level = 2
				}
				out = append(out, b)
			}
		case "list":
			items := make([]string, 0, len(b.Items))
			for _, item := range b.Items {
				if strings.TrimSpace(item) != "" {
					items = append(items, strings.TrimSpace(item))
				}
			}
			if len(items) > 0 {
				b.Items = items
				out = append(out, b)
			}
		case "image", "audio", "video":
			if b.URL != "" {
				out = append(out, b)
			}
		case "interactive", "timeline", "chart":
			if b.Text != "" || len(b.Items) > 0 {
				out = append(out, b)
			}
		case "table":
			rows := make([][]string, 0, len(b.Rows))
			for _, row := range b.Rows {
				cleanRow := make([]string, 0, len(row))
				for _, cell := range row {
					cleanRow = append(cleanRow, strings.TrimSpace(cell))
				}
				if len(cleanRow) > 0 {
					rows = append(rows, cleanRow)
				}
			}
			if len(rows) > 0 {
				b.Rows = rows
				out = append(out, b)
			}
		}
	}
	return out
}

func CountWords(blocks []store.Block) int {
	count := 0
	for _, b := range blocks {
		text := b.Text + " " + strings.Join(b.Items, " ")
		for _, row := range b.Rows {
			text += " " + strings.Join(row, " ")
		}
		count += len(strings.Fields(text))
		for _, r := range text {
			if r >= 0x3400 && r <= 0x9fff {
				count++
			}
		}
	}
	return count
}

func validatePublicURL(rawURL string) (*url.URL, error) {
	parsed, err := url.Parse(rawURL)
	if err != nil {
		return nil, err
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return nil, errors.New("only http and https URLs are supported")
	}
	if os.Getenv("LONGFORM_ALLOW_PRIVATE_FETCH") == "1" {
		return parsed, nil
	}
	host := parsed.Hostname()
	if strings.EqualFold(host, "localhost") || host == "" {
		return nil, errors.New("local hostnames are blocked")
	}
	ips, err := net.LookupIP(host)
	if err != nil {
		return nil, fmt.Errorf("resolve host: %w", err)
	}
	for _, ip := range ips {
		if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsUnspecified() {
			return nil, errors.New("private and local network addresses are blocked")
		}
	}
	return parsed, nil
}

func trim(s string, n int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) <= n {
		return string(r)
	}
	return string(r[:n]) + "…"
}

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
