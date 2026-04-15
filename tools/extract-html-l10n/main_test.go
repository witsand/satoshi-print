package main

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// moduleRoot is the satoshi-print directory (parent of tools/).
func moduleRoot(t *testing.T) string {
	t.Helper()
	_, thisFile, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("runtime.Caller")
	}
	pkgDir := filepath.Dir(thisFile)
	return filepath.Clean(filepath.Join(pkgDir, "..", ".."))
}

func TestStripTags(t *testing.T) {
	got := stripTags(`  Hello <b>world</b>  `)
	if got != "Hello world" {
		t.Fatalf("stripTags: %q", got)
	}
}

func TestSmokeExtractPrintHTML(t *testing.T) {
	htmlPath := filepath.Join(moduleRoot(t), "print.html")
	rawBytes, err := os.ReadFile(htmlPath)
	if err != nil {
		t.Skip("print.html not found:", err)
	}
	order, out := extractAll(string(rawBytes))
	required := []string{
		"print.voucher.topUpLabel",
		"print.voucher.titleMain",
		"print.voucher.expiryLine",
		"print.voucher.cta",
		"print.voucher.claimQrTitle",
		"print.voucher.expiryUnit.day",
		"print.voucher.expiryUnit.days",
		"print.voucher.expiryUnit.week",
		"print.voucher.expiryUnit.weeks",
		"print.voucher.expiryUnit.month",
		"print.voucher.expiryUnit.months",
	}
	if len(order) != len(required) {
		t.Fatalf("expected %d unique data-i18n keys, got %d: %v", len(required), len(order), order)
	}
	for i, k := range required {
		if i >= len(order) || order[i] != k {
			t.Fatalf("key order mismatch at %d: want %q got %v", i, k, order)
		}
		if _, ok := out[k]; !ok {
			t.Errorf("missing key %q", k)
		}
	}
	if out["print.voucher.topUpLabel"]["text"] != "Top up code" {
		t.Fatalf("topUpLabel: %q", out["print.voucher.topUpLabel"]["text"])
	}
	exp := out["print.voucher.expiryLine"]["text"]
	if !strings.Contains(exp, "{expiry}") {
		t.Fatalf("expiryLine must contain {expiry} placeholder: %q", exp)
	}
	if out["print.voucher.cta"]["text"] != "Scan to claim your sats →" {
		t.Fatalf("cta: %q", out["print.voucher.cta"]["text"])
	}
	if len(order) != len(out) {
		t.Fatalf("order vs out: %d vs %d", len(order), len(out))
	}
}
