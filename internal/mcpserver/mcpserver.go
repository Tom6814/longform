package mcpserver

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/Tom6814/longform/internal/agent"
	"github.com/Tom6814/longform/internal/store"
)

type emptyInput struct{}

type listImportRequestsInput struct {
	Status string `json:"status,omitempty" jsonschema:"Filter by status: queued, running, completed, failed. Empty returns all."`
}

type jobInput struct {
	ID string `json:"id" jsonschema:"Import request id"`
}

type urlInput struct {
	URL string `json:"url" jsonschema:"Absolute http or https URL"`
}

type putArticleInput struct {
	ID          string        `json:"id,omitempty" jsonschema:"Existing article id to update; empty creates a new article"`
	JobID       string        `json:"jobId,omitempty" jsonschema:"Import request id this article satisfies"`
	URL         string        `json:"url" jsonschema:"Original canonical article URL"`
	FinalURL    string        `json:"finalUrl,omitempty"`
	Title       string        `json:"title"`
	Author      string        `json:"author,omitempty"`
	SiteName    string        `json:"siteName,omitempty"`
	PublishedAt string        `json:"publishedAt,omitempty"`
	Excerpt     string        `json:"excerpt,omitempty"`
	Language    string        `json:"language,omitempty"`
	CoverImage  string        `json:"coverImage,omitempty"`
	Blocks      []store.Block `json:"blocks" jsonschema:"Normalized article blocks in reading order"`
}

type completeJobInput struct {
	ID        string `json:"id"`
	ArticleID string `json:"articleId"`
	Note      string `json:"note,omitempty"`
}

type failJobInput struct {
	ID    string `json:"id"`
	Error string `json:"error"`
}

type articleIDInput struct {
	ID string `json:"id"`
}

type updateArticleInput struct {
	ID       string   `json:"id"`
	Status   string   `json:"status,omitempty" jsonschema:"unread, reading, finished, or archived"`
	Progress *float64 `json:"progress,omitempty" jsonschema:"0 through 1"`
	Position string   `json:"position,omitempty"`
}

type vocabularyInput struct {
	Term      string `json:"term"`
	Meaning   string `json:"meaning"`
	Context   string `json:"context,omitempty"`
	ArticleID string `json:"articleId,omitempty"`
}

func Handler(st *store.Store, allowPublicHost ...bool) http.Handler {
	srv := mcp.NewServer(&mcp.Implementation{
		Name:        "longform",
		Title:       "Longform Reading Library",
		Description: "Personal long-form reading library and article import workspace",
		Version:     "0.1.0",
	}, &mcp.ServerOptions{Instructions: instructions})

	mcp.AddTool(srv, &mcp.Tool{
		Name:        "list_import_requests",
		Description: "List article import requests created in the web app. External agents should usually call this with status=queued, then claim one request.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in listImportRequestsInput) (*mcp.CallToolResult, any, error) {
		return nil, map[string]any{"jobs": st.ListJobs(in.Status)}, nil
	})

	mcp.AddTool(srv, &mcp.Tool{
		Name:        "create_import_request",
		Description: "Create a queued article import request for a URL.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in urlInput) (*mcp.CallToolResult, any, error) {
		if strings.TrimSpace(in.URL) == "" {
			return nil, nil, errors.New("url is required")
		}
		job := st.CreateJob(strings.TrimSpace(in.URL))
		return nil, map[string]any{"job": job}, nil
	})

	mcp.AddTool(srv, &mcp.Tool{
		Name:        "claim_import_request",
		Description: "Claim a queued import request before working on it, preventing duplicate agent work.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in jobInput) (*mcp.CallToolResult, any, error) {
		job, ok := st.GetJob(in.ID)
		if !ok {
			return nil, nil, errors.New("job not found")
		}
		if job.Status != "queued" && job.Status != "failed" {
			return nil, nil, fmt.Errorf("job is %s, not claimable", job.Status)
		}
		st.UpdateJob(in.ID, func(j *store.ImportJob) {
			j.Status = "running"
			j.Error = ""
			j.Logs = append(j.Logs, time.Now().Format("15:04:05")+"  外部 agent 已认领任务")
		})
		job, _ = st.GetJob(in.ID)
		return nil, map[string]any{"job": job}, nil
	})

	mcp.AddTool(srv, &mcp.Tool{
		Name:        "fetch_page",
		Description: "Fetch a static web page and return status, final URL, metadata, readable text, images and HTML excerpts. Use before render_page.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in urlInput) (*mcp.CallToolResult, any, error) {
		return nil, agent.FetchPage(in.URL), nil
	})

	mcp.AddTool(srv, &mcp.Tool{
		Name:        "render_page",
		Description: "Render a JavaScript-heavy page in headless Chrome and return post-render title, text, metadata, readable content and HTML excerpts.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in urlInput) (*mcp.CallToolResult, any, error) {
		return nil, agent.RenderPage(ctx, in.URL), nil
	})

	mcp.AddTool(srv, &mcp.Tool{
		Name:        "put_article",
		Description: "Create or update a normalized article in the reading library. Blocks must preserve the original reading order and use paragraph, heading, quote, list, image, audio, video, table, math, interactive, timeline, chart, code, divider types.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in putArticleInput) (*mcp.CallToolResult, any, error) {
		blocks := agent.CleanBlocks(in.Blocks)
		if strings.TrimSpace(in.Title) == "" {
			return nil, nil, errors.New("title is required")
		}
		if len(blocks) == 0 {
			return nil, nil, errors.New("at least one valid content block is required")
		}
		article := store.Article{
			ID:          in.ID,
			URL:         strings.TrimSpace(in.URL),
			FinalURL:    strings.TrimSpace(in.FinalURL),
			Title:       strings.TrimSpace(in.Title),
			Author:      strings.TrimSpace(in.Author),
			SiteName:    strings.TrimSpace(in.SiteName),
			PublishedAt: strings.TrimSpace(in.PublishedAt),
			Excerpt:     strings.TrimSpace(in.Excerpt),
			Language:    strings.TrimSpace(in.Language),
			CoverImage:  strings.TrimSpace(in.CoverImage),
			Blocks:      blocks,
			WordCount:   agent.CountWords(blocks),
			Status:      "unread",
			ImportJobID: in.JobID,
		}
		if in.ID != "" {
			if old, ok := st.GetArticle(in.ID); ok {
				article.Status = old.Status
				article.Progress = old.Progress
				article.Position = old.Position
				article.ReadingSecond = old.ReadingSecond
				article.CreatedAt = old.CreatedAt
			}
		}
		article = st.UpsertArticle(article)
		return nil, map[string]any{"article": article}, nil
	})

	mcp.AddTool(srv, &mcp.Tool{
		Name:        "complete_import_request",
		Description: "Mark an import request completed and link it to the imported article.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in completeJobInput) (*mcp.CallToolResult, any, error) {
		if _, ok := st.GetArticle(in.ArticleID); !ok {
			return nil, nil, errors.New("article not found")
		}
		if _, ok := st.GetJob(in.ID); !ok {
			return nil, nil, errors.New("job not found")
		}
		st.UpdateJob(in.ID, func(j *store.ImportJob) {
			j.Status = "completed"
			j.ArticleID = in.ArticleID
			if in.Note != "" {
				j.Logs = append(j.Logs, time.Now().Format("15:04:05")+"  "+in.Note)
			}
		})
		job, _ := st.GetJob(in.ID)
		return nil, map[string]any{"job": job}, nil
	})

	mcp.AddTool(srv, &mcp.Tool{
		Name:        "fail_import_request",
		Description: "Mark an import request failed with a concise reason visible in the web app.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in failJobInput) (*mcp.CallToolResult, any, error) {
		if strings.TrimSpace(in.Error) == "" {
			return nil, nil, errors.New("error is required")
		}
		if _, ok := st.GetJob(in.ID); !ok {
			return nil, nil, errors.New("job not found")
		}
		st.UpdateJob(in.ID, func(j *store.ImportJob) {
			j.Status = "failed"
			j.Error = in.Error
			j.Logs = append(j.Logs, time.Now().Format("15:04:05")+"  导入失败："+in.Error)
		})
		job, _ := st.GetJob(in.ID)
		return nil, map[string]any{"job": job}, nil
	})

	mcp.AddTool(srv, &mcp.Tool{
		Name:        "list_articles",
		Description: "List articles in the reading library with progress, status, metadata and word counts.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in emptyInput) (*mcp.CallToolResult, any, error) {
		return nil, map[string]any{"articles": st.ListArticles()}, nil
	})

	mcp.AddTool(srv, &mcp.Tool{
		Name:        "get_article",
		Description: "Get one article including all normalized content blocks.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in articleIDInput) (*mcp.CallToolResult, any, error) {
		article, ok := st.GetArticle(in.ID)
		if !ok {
			return nil, nil, errors.New("article not found")
		}
		return nil, map[string]any{"article": article}, nil
	})

	mcp.AddTool(srv, &mcp.Tool{
		Name:        "update_article",
		Description: "Update article reading status, progress, or reader position.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in updateArticleInput) (*mcp.CallToolResult, any, error) {
		article, ok := st.PatchArticle(in.ID, func(a *store.Article) {
			if in.Status != "" {
				a.Status = in.Status
			}
			if in.Progress != nil {
				a.Progress = max(0, min(1, *in.Progress))
			}
			if in.Position != "" {
				a.Position = in.Position
			}
			a.LastReadAt = time.Now()
		})
		if !ok {
			return nil, nil, errors.New("article not found")
		}
		return nil, map[string]any{"article": article}, nil
	})

	mcp.AddTool(srv, &mcp.Tool{
		Name:        "add_vocabulary",
		Description: "Add a word or phrase to the user's vocabulary notebook.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in vocabularyInput) (*mcp.CallToolResult, any, error) {
		if strings.TrimSpace(in.Term) == "" {
			return nil, nil, errors.New("term is required")
		}
		item := st.AddVocabulary(in.Term, in.Meaning, in.Context, in.ArticleID)
		return nil, map[string]any{"item": item}, nil
	})

	mcp.AddTool(srv, &mcp.Tool{
		Name:        "list_vocabulary",
		Description: "List vocabulary notebook entries.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in emptyInput) (*mcp.CallToolResult, any, error) {
		return nil, map[string]any{"vocabulary": st.ListVocabulary()}, nil
	})

	return mcp.NewStreamableHTTPHandler(func(r *http.Request) *mcp.Server { return srv }, &mcp.StreamableHTTPOptions{JSONResponse: true, DisableLocalhostProtection: len(allowPublicHost) > 0 && allowPublicHost[0]})
}

const instructions = `Longform is a personal MCP-first reading library. The web app creates queued import requests; external agents perform the actual reading, extraction and structuring.

Recommended import workflow:
1. Call list_import_requests with status="queued".
2. Choose one request and call claim_import_request.
3. Inspect the URL with fetch_page. If the result is incomplete, JavaScript-dependent, or clearly not the article, use render_page.
4. Read the content like a human editor. Remove navigation, ads, recommendations, comments, subscription boxes and controls. Preserve the original article faithfully.
5. Build normalized blocks in reading order: paragraph, heading, quote, list, image, audio, video, table, math, interactive, timeline, chart, code, divider. Do not summarize instead of preserving the text. Use interactive/timeline/chart as simple readable stand-ins for source demos rather than trying to reproduce the original product exactly. Do not import long article-length audio; short illustrative clips may use audio blocks. Preserve section anchors in block.anchor when the source has stable ids. Inline links may be written as Markdown links in text/items; keep #fragment links for jumps inside the article.
6. Call put_article with the request id in jobId.
7. Call complete_import_request. If the page cannot be imported, call fail_import_request with a concise reason.

Image URLs should be absolute. Keep headings hierarchical. Preserve code and meaningful lists. Do not invent missing metadata.`

func min(a, b float64) float64 {
	if a < b {
		return a
	}
	return b
}

func max(a, b float64) float64 {
	if a > b {
		return a
	}
	return b
}
