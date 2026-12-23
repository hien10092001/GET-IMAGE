import { Router } from "express";
import { assertSupabase } from "../supabase.js";
import { authMiddleware, roleMiddleware } from "../middleware/auth.js";

const router = Router();
router.use(authMiddleware, roleMiddleware("Admin"));

const normalizeKind = (v) => (String(v || "").trim().toLowerCase() === "reefer" ? "reefer" : "dry");
const normalizeBool = (v) => v === true || v === "true" || v === 1 || v === "1";
const normalizeTabId = (v) => String(v || "").trim();

const mapTab = (r) => r && ({ _id: r.id, id: r.id, name: r.name, kind: r.kind, enableSitCang: !!r.enable_sit_cang, order: r.order || 0, isDefault: !!r.is_default, createdAt: r.created_at, updatedAt: r.updated_at });
const mapItem = (r) => r && ({
  _id: r.id, id: r.id,
  kind: r.kind || "dry", tabId: r.tab_id || "",
  containerNo: r.container_no || "", nBg: r.n_bg || "", nApr: r.n_apr || "", sztp: r.sztp || "",
  nComplete: r.n_complete || "", nSc: r.n_sc || "", nVs: r.n_vs || "", nPti: r.n_pti || "", nGuiHinh: r.n_gui_hinh || "",
  remark: r.remark || "", tienApr: r.tien_apr || "", tienHt: r.tien_ht || "",
  chiTietSc: r.chi_tiet_sc || "", chiTietBg: r.chi_tiet_bg || "", chiTietApp: r.chi_tiet_app || "",
  order: r.order || 0, createdAt: r.created_at, updatedAt: r.updated_at,
});
const unmapItem = (item) => ({
  tab_id: normalizeTabId(item.tabId),
  kind: normalizeKind(item.kind),
  container_no: String(item.containerNo || "").trim().toUpperCase(),
  n_bg: String(item.nBg || "").trim(),
  n_apr: String(item.nApr || "").trim(),
  sztp: String(item.sztp || "").trim(),
  n_complete: String(item.nComplete || "").trim(),
  n_sc: String(item.nSc || "").trim(),
  n_vs: String(item.nVs || "").trim(),
  n_pti: String(item.nPti || "").trim(),
  n_gui_hinh: String(item.nGuiHinh || "").trim(),
  remark: String(item.remark || "").trim(),
  tien_apr: String(item.tienApr || "").trim(),
  tien_ht: String(item.tienHt || "").trim(),
  chi_tiet_sc: String(item.chiTietSc || "").trim(),
  chi_tiet_bg: String(item.chiTietBg || "").trim(),
  chi_tiet_app: String(item.chiTietApp || "").trim(),
});

const normalizeEorRows = (rows) => (Array.isArray(rows) ? rows : []).map((r, i) => ({
  _key: String(r?._key || `eor-${Date.now()}-${i}`),
  estimateNo: String(r?.estimateNo || "").trim(),
  estimateDate: String(r?.estimateDate || "").trim(),
  container: String(r?.container || "").trim().toUpperCase(),
  size: String(r?.size || "").trim(),
  labor: String(r?.labor ?? "").trim(),
  component: String(r?.component || "").trim(),
  location: String(r?.location || "").trim(),
  damage: String(r?.damage || "").trim(),
  repair: String(r?.repair || "").trim(),
  length: String(r?.length ?? "").trim(),
  width: String(r?.width ?? "").trim(),
  qty: String(r?.qty ?? "").trim(),
  hour: String(r?.hour || "1").trim() || "1",
  material: String(r?.material ?? "").trim(),
}));
const normalizeEorHistory = (body) => {
  const rows = normalizeEorRows(body.rows);
  return {
    tab_id: normalizeTabId(body.tabId),
    name: String(body.name || "").trim(),
    source_file: String(body.sourceFile || "").trim(),
    estimate_date: String(body.estimateDate || "").trim(),
    rows,
    row_count: rows.length,
  };
};
const mapEor = (r) => r && ({ _id: r.id, id: r.id, tabId: r.tab_id || "", name: r.name || "", sourceFile: r.source_file || "", estimateDate: r.estimate_date || "", rowCount: r.row_count || 0, rows: r.rows || [], createdAt: r.created_at, updatedAt: r.updated_at });

async function selectAllSanLuong(sb, tabId) {
  const pageSize = 1000;
  let from = 0;
  const all = [];
  while (true) {
    let q = sb.from("san_luong_ht").select("*").order("order", { ascending: true }).order("created_at", { ascending: true }).range(from, from + pageSize - 1);
    if (tabId) q = q.eq("tab_id", tabId);
    const { data, error } = await q;
    if (error) throw error;
    const rows = data || [];
    all.push(...rows);
    if (rows.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

const defaultTabId = async () => {
  const sb = assertSupabase();
  const { data } = await sb.from("san_luong_tabs").select("id").order("order", { ascending: true }).order("created_at", { ascending: true }).limit(1).maybeSingle();
  return data ? String(data.id) : "";
};

router.get("/tabs", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("san_luong_tabs").select("*").order("order", { ascending: true }).order("created_at", { ascending: true });
    if (error) throw error;
    res.json((data || []).map(mapTab));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/tabs", authMiddleware, async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const kind = normalizeKind(req.body.kind);
    const enableSitCang = normalizeBool(req.body.enableSitCang);
    if (!name) return res.status(400).json({ message: "Nhap ten tab" });
    const sb = assertSupabase();
    const { data: maxOrderDoc } = await sb.from("san_luong_tabs").select("order").order("order", { ascending: false }).limit(1).maybeSingle();
    const { data, error } = await sb.from("san_luong_tabs").insert({ name, kind, enable_sit_cang: enableSitCang, order: (maxOrderDoc?.order || 0) + 1 }).select().single();
    if (error) throw error;
    res.status(201).json(mapTab(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put("/tabs/:id", authMiddleware, async (req, res) => {
  try {
    const hasName = req.body.name !== undefined;
    const name = String(req.body.name || "").trim();
    if (hasName && !name) return res.status(400).json({ message: "Nhap ten tab" });
    const sb = assertSupabase();
    const { data: tab } = await sb.from("san_luong_tabs").select("*").eq("id", req.params.id).maybeSingle();
    if (!tab) return res.status(404).json({ message: "Khong tim thay tab" });
    if (tab.is_default && hasName && name !== tab.name) return res.status(400).json({ message: "Tab mac dinh khong the doi ten" });
    const patch = {};
    if (hasName && !tab.is_default) patch.name = name;
    if (req.body.enableSitCang !== undefined) patch.enable_sit_cang = normalizeBool(req.body.enableSitCang);
    const { data, error } = await sb.from("san_luong_tabs").update(patch).eq("id", tab.id).select().single();
    if (error) throw error;
    res.json(mapTab(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.delete("/tabs/:id", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data: tab } = await sb.from("san_luong_tabs").select("*").eq("id", req.params.id).maybeSingle();
    if (!tab) return res.status(404).json({ message: "Khong tim thay tab" });
    if (tab.is_default) return res.status(400).json({ message: "Khong the xoa tab mac dinh" });
    const { data: removed } = await sb.from("san_luong_ht").delete().eq("tab_id", String(tab.id)).select("id");
    await sb.from("eor_histories").delete().eq("tab_id", String(tab.id));
    await sb.from("san_luong_tabs").delete().eq("id", tab.id);
    res.json({ deleted: true, removedItems: (removed || []).length });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/eor-history", authMiddleware, async (req, res) => {
  try {
    const tabId = normalizeTabId(req.query.tabId);
    const sb = assertSupabase();
    let q = sb.from("eor_histories").select("id,tab_id,name,source_file,estimate_date,row_count,created_at,updated_at").order("created_at", { ascending: false });
    if (tabId) q = q.eq("tab_id", tabId);
    const { data, error } = await q;
    if (error) throw error;
    res.json((data || []).map(mapEor));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/eor-history/:id", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("eor_histories").select("*").eq("id", req.params.id).maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Khong tim thay lich su EOR" });
    res.json(mapEor(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/eor-history", authMiddleware, async (req, res) => {
  try {
    const data = normalizeEorHistory(req.body);
    if (!data.name) return res.status(400).json({ message: "Nhap ten EOR" });
    const sb = assertSupabase();
    const { data: created, error } = await sb.from("eor_histories").insert(data).select().single();
    if (error) throw error;
    res.status(201).json(mapEor(created));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put("/eor-history/:id", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data: record } = await sb.from("eor_histories").select("*").eq("id", req.params.id).maybeSingle();
    if (!record) return res.status(404).json({ message: "Khong tim thay lich su EOR" });
    const patch = {};
    if (req.body.name !== undefined) {
      const name = String(req.body.name || "").trim();
      if (!name) return res.status(400).json({ message: "Nhap ten EOR" });
      patch.name = name;
    }
    if (req.body.sourceFile !== undefined) patch.source_file = String(req.body.sourceFile || "").trim();
    if (req.body.estimateDate !== undefined) patch.estimate_date = String(req.body.estimateDate || "").trim();
    if (req.body.rows !== undefined) { patch.rows = normalizeEorRows(req.body.rows); patch.row_count = patch.rows.length; }
    const { data, error } = await sb.from("eor_histories").update(patch).eq("id", record.id).select().single();
    if (error) throw error;
    res.json(mapEor(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.delete("/eor-history/:id", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("eor_histories").delete().eq("id", req.params.id).select("id").maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Khong tim thay lich su EOR" });
    res.json({ deleted: true });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/", authMiddleware, async (req, res) => {
  try {
    const tabId = normalizeTabId(req.query.tabId);
    const sb = assertSupabase();
    const data = await selectAllSanLuong(sb, tabId || undefined);
    res.json((data || []).map(mapItem));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/import", authMiddleware, async (req, res) => {
  try {
    const { items } = req.body;
    if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ message: "Khong co du lieu de nhap" });
    const uniqueMap = new Map();
    for (const raw of items) { const item = unmapItem(raw); if (item.container_no) uniqueMap.set(`${item.tab_id}:${item.container_no}`, item); }
    const normalized = [...uniqueMap.values()];
    if (!normalized.length) return res.status(400).json({ message: "Khong co dong du lieu hop le" });
    if (normalized.some(i => !i.tab_id)) {
      const fallback = await defaultTabId();
      if (!fallback) return res.status(400).json({ message: "Chua co tab de nhap du lieu" });
      normalized.forEach(i => { if (!i.tab_id) i.tab_id = fallback; });
    }
    const sb = assertSupabase();
    // fetch existing for these keys
    const tabIds = [...new Set(normalized.map(i => i.tab_id))];
    let existing = [];
    for (const tid of tabIds) {
      const nos = normalized.filter(i => i.tab_id === tid).map(i => i.container_no);
      const { data } = await sb.from("san_luong_ht").select("id,tab_id,container_no").eq("tab_id", tid).in("container_no", nos);
      existing = existing.concat(data || []);
    }
    const existingSet = new Set(existing.map(d => `${d.tab_id || ""}:${d.container_no}`));
    const { data: maxOrderDoc } = await sb.from("san_luong_ht").select("order").order("order", { ascending: false }).limit(1).maybeSingle();
    let nextOrder = (maxOrderDoc?.order || 0) + 1;
    const toInsert = [];
    for (const item of normalized) {
      const fields = { kind: item.kind, n_bg: item.n_bg, n_apr: item.n_apr, sztp: item.sztp, n_complete: item.n_complete, n_sc: item.n_sc, n_vs: item.n_vs, n_pti: item.n_pti, n_gui_hinh: item.n_gui_hinh, remark: item.remark, tien_ht: item.tien_ht, chi_tiet_sc: item.chi_tiet_sc, chi_tiet_bg: item.chi_tiet_bg, chi_tiet_app: item.chi_tiet_app };
      if (existingSet.has(`${item.tab_id}:${item.container_no}`)) {
        await sb.from("san_luong_ht").update(fields).eq("tab_id", item.tab_id).eq("container_no", item.container_no);
      } else {
        toInsert.push({ ...item, order: nextOrder++ });
      }
    }
    if (toInsert.length) await sb.from("san_luong_ht").insert(toInsert);
    const all = await selectAllSanLuong(sb);
    res.json({ imported: normalized.length, items: (all || []).map(mapItem) });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/", authMiddleware, async (req, res) => {
  try {
    const item = unmapItem(req.body);
    if (!item.container_no) return res.status(400).json({ message: "Thieu so container" });
    if (!item.tab_id) { const fallback = await defaultTabId(); if (!fallback) return res.status(400).json({ message: "Chua co tab de them du lieu" }); item.tab_id = fallback; }
    const sb = assertSupabase();
    const { data: maxOrderDoc } = await sb.from("san_luong_ht").select("order").order("order", { ascending: false }).limit(1).maybeSingle();
    const { data, error } = await sb.from("san_luong_ht").insert({ ...item, order: (maxOrderDoc?.order || 0) + 1 }).select().single();
    if (error) throw error;
    res.status(201).json(mapItem(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/delete-many", authMiddleware, async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ message: "Chua chon dong de xoa" });
    const sb = assertSupabase();
    const { data, error } = await sb.from("san_luong_ht").delete().in("id", ids).select("id");
    if (error) throw error;
    res.json({ deleted: (data || []).length });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/insert-many", authMiddleware, async (req, res) => {
  try {
    const { items } = req.body;
    if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ message: "Khong co du lieu de them" });
    const normalized = items.map(unmapItem).filter(i => i.container_no);
    if (!normalized.length) return res.status(400).json({ message: "Khong co dong du lieu hop le" });
    if (normalized.some(i => !i.tab_id)) { const fallback = await defaultTabId(); if (!fallback) return res.status(400).json({ message: "Chua co tab de them du lieu" }); normalized.forEach(i => { if (!i.tab_id) i.tab_id = fallback; }); }
    const sb = assertSupabase();
    const { data: maxOrderDoc } = await sb.from("san_luong_ht").select("order").order("order", { ascending: false }).limit(1).maybeSingle();
    let nextOrder = (maxOrderDoc?.order || 0) + 1;
    const docs = normalized.map(item => ({ ...item, order: nextOrder++ }));
    const { error } = await sb.from("san_luong_ht").insert(docs);
    if (error) throw error;
    const all = await selectAllSanLuong(sb);
    res.json({ inserted: docs.length, items: (all || []).map(mapItem) });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/update-many", authMiddleware, async (req, res) => {
  try {
    const { ids, nApr, nComplete, nSc, nVs, nPti, nGuiHinh, tienApr } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ message: "Chua chon dong de cap nhat" });
    const fields = {};
    if (nApr !== undefined) fields.n_apr = String(nApr || "").trim();
    if (nComplete !== undefined) fields.n_complete = String(nComplete || "").trim();
    if (nSc !== undefined) fields.n_sc = String(nSc || "").trim();
    if (nVs !== undefined) fields.n_vs = String(nVs || "").trim();
    if (nPti !== undefined) fields.n_pti = String(nPti || "").trim();
    if (nGuiHinh !== undefined) fields.n_gui_hinh = String(nGuiHinh || "").trim();
    if (tienApr !== undefined) fields.tien_apr = String(tienApr || "").trim();
    if (Object.keys(fields).length === 0) return res.status(400).json({ message: "Khong co du lieu cap nhat" });
    const sb = assertSupabase();
    const { data, error } = await sb.from("san_luong_ht").update(fields).in("id", ids).select("id");
    if (error) throw error;
    const all = await selectAllSanLuong(sb);
    res.json({ updated: (data || []).length, items: (all || []).map(mapItem) });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put("/:id", authMiddleware, async (req, res) => {
  try {
    const item = unmapItem(req.body);
    if (!item.container_no) return res.status(400).json({ message: "Thieu so container" });
    const update = { ...item };
    if (!update.tab_id) delete update.tab_id;
    const sb = assertSupabase();
    const { data, error } = await sb.from("san_luong_ht").update(update).eq("id", req.params.id).select().maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Khong tim thay dong du lieu" });
    res.json(mapItem(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("san_luong_ht").delete().eq("id", req.params.id).select("id").maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Khong tim thay dong du lieu" });
    res.json({ message: "Da xoa" });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

export default router;
