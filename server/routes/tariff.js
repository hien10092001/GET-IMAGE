import { Router } from "express";
import { assertSupabase } from "../supabase.js";
import { authMiddleware, usernameMiddleware } from "../middleware/auth.js";

const router = Router();
router.use(authMiddleware, usernameMiddleware("baogia", "admin"));

const actor = (req) => req.user?.username || "";

function missingTable(res, err) {
  if (String(err?.message || "").includes("Could not find the table")) {
    return res.status(400).json({
      code: "MISSING_TABLE",
      message: "Chưa có bảng TARIFF trên Supabase. Vui lòng chạy file supabase/tariff.sql trong Supabase SQL Editor.",
    });
  }
  return res.status(500).json({ message: err?.message || "Lỗi server" });
}

router.get("/files", async (_req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("tariff_files").select("*").order("created_at", { ascending: false });
    if (error) throw error;
    res.json(Array.isArray(data) ? data : []);
  } catch (err) {
    missingTable(res, err);
  }
});

router.get("/files/:id", async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("tariff_files").select("*").eq("id", req.params.id).maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Không tìm thấy file Tariff" });
    res.json(data);
  } catch (err) {
    missingTable(res, err);
  }
});

router.post("/files", async (req, res) => {
  try {
    const body = req.body || {};
    const name = String(body.name || "").trim() || "Tariff mới";
    const sb = assertSupabase();
    const { data, error } = await sb.from("tariff_files").insert({
      name,
      source_file: String(body.sourceFile || ""),
      headers: Array.isArray(body.headers) ? body.headers : [],
      description_column: Number.isInteger(body.descriptionColumn) ? body.descriptionColumn : -1,
      header_row: Number.isInteger(body.headerRow) ? body.headerRow : 0,
      rows: Array.isArray(body.rows) ? body.rows : [],
      created_by: actor(req),
    }).select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    missingTable(res, err);
  }
});

router.put("/files/:id", async (req, res) => {
  try {
    const body = req.body || {};
    const update = {};
    if (body.name !== undefined) update.name = String(body.name || "").trim() || "Tariff";
    if (body.headers !== undefined) update.headers = Array.isArray(body.headers) ? body.headers : [];
    if (body.descriptionColumn !== undefined) update.description_column = Number(body.descriptionColumn) || -1;
    if (body.headerRow !== undefined) update.header_row = Number(body.headerRow) || 0;
    if (body.rows !== undefined) update.rows = Array.isArray(body.rows) ? body.rows : [];
    const sb = assertSupabase();
    const { data, error } = await sb.from("tariff_files").update(update).eq("id", req.params.id).select().single();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Không tìm thấy file Tariff" });
    res.json(data);
  } catch (err) {
    missingTable(res, err);
  }
});

router.delete("/files/:id", async (req, res) => {
  try {
    const sb = assertSupabase();
    const { error } = await sb.from("tariff_files").delete().eq("id", req.params.id);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    missingTable(res, err);
  }
});

router.get("/dictionary", async (_req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("tariff_translations").select("*").order("source", { ascending: true });
    if (error) throw error;
    res.json(Array.isArray(data) ? data : []);
  } catch (err) {
    missingTable(res, err);
  }
});

router.put("/dictionary", async (req, res) => {
  try {
    const entries = Array.isArray(req.body?.items) ? req.body.items : [];
    const clean = entries
      .map(e => ({
        source: String(e?.source || "").trim(),
        vietnamese: String(e?.vietnamese ?? "").trim(),
      }))
      .filter(e => e.source);
    if (!clean.length) return res.json({ items: [] });
    // upsert trên cột unique "source"
    const payload = clean.map(e => ({
      source: e.source,
      vietnamese: e.vietnamese,
      created_by: actor(req),
    }));
    const sb = assertSupabase();
    const { error } = await sb.from("tariff_translations").upsert(payload, { onConflict: "source" });
    if (error) throw error;
    const { data } = await sb.from("tariff_translations").select("*").order("source", { ascending: true });
    res.json({ items: Array.isArray(data) ? data : [] });
  } catch (err) {
    missingTable(res, err);
  }
});

router.post("/dictionary/delete", async (req, res) => {
  try {
    const sources = Array.isArray(req.body?.sources) ? req.body.sources.map(s => String(s || "").trim()).filter(Boolean) : [];
    if (!sources.length) return res.json({ ok: true });
    const sb = assertSupabase();
    const { error } = await sb.from("tariff_translations").delete().in("source", sources);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    missingTable(res, err);
  }
});

export default router;
