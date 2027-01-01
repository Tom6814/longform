package main

import (
	"log"
	"net/http"
	"os"
	"path/filepath"

	"github.com/egoist/mygo"

	apiserver "github.com/Tom6814/longform/internal/server"
	"github.com/Tom6814/longform/internal/service"
	"github.com/Tom6814/longform/internal/store"
)

func main() {
	app := mygo.App
	app.SetName("Longform")

	dataPath, err := longformDataPath()
	if err != nil {
		log.Fatal(err)
	}
	st, err := store.Open(dataPath)
	if err != nil {
		log.Fatal(err)
	}
	mygo.BindAs("Longform", service.New(st))

	app.WhenReady(func() {
		go serveHTTP(st)
		openMainWindow()
	})
	app.OnWindowAllClosed(func() {})
	app.OnActivate(func(hasVisibleWindows bool) {
		if !hasVisibleWindows {
			openMainWindow()
		}
	})
	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}

func openMainWindow() {
	mygo.NewWindow(mygo.WindowOptions{
		Title:           "Longform",
		Width:           1180,
		Height:          780,
		MinWidth:        420,
		MinHeight:       560,
		TitleBarStyle:   mygo.TitleBarHidden,
		TitleBarHeight:  64,
		BackgroundColor: "#f7f8f6",
		URL:             "/",
	})
}

func serveHTTP(st *store.Store) {
	addr := os.Getenv("LONGFORM_ADDR")
	if addr == "" {
		addr = ":8080"
	}
	root, err := os.Getwd()
	if err != nil {
		log.Printf("working directory: %v", err)
		return
	}
	webDist := os.Getenv("LONGFORM_WEB_DIST")
	if webDist == "" {
		webDist = filepath.Join(root, "web", "dist")
	}
	log.Printf("longform MCP and API listening on %s", addr)
	if err := http.ListenAndServe(addr, apiserver.New(st, webDist).Routes()); err != nil {
		log.Printf("longform HTTP server: %v", err)
	}
}

func longformDataPath() (string, error) {
	if path := os.Getenv("LONGFORM_DATA"); path != "" {
		return path, nil
	}
	dir, err := mygo.App.Path(mygo.PathUserData)
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "state.json"), nil
}
