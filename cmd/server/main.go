package main

import (
	"log"
	"net/http"
	"os"
	"path/filepath"

	"github.com/Tom6814/longform/internal/server"
	"github.com/Tom6814/longform/internal/store"
)

func main() {
	root, err := os.Getwd()
	if err != nil {
		log.Fatal(err)
	}
	dataPath := os.Getenv("LONGFORM_DATA")
	if dataPath == "" {
		dataPath = filepath.Join(root, "data", "state.json")
	}
	webDist := os.Getenv("LONGFORM_WEB_DIST")
	if webDist == "" {
		webDist = filepath.Join(root, "web", "dist")
	}
	addr := os.Getenv("LONGFORM_ADDR")
	if addr == "" {
		addr = ":8080"
	}
	st, err := store.Open(dataPath)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("longform listening on %s", addr)
	log.Fatal(http.ListenAndServe(addr, server.New(st, webDist).Routes()))
}
