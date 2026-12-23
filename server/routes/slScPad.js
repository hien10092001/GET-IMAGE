import { Router } from "express";
import { assertSupabase } from "../supabase.js";
import { authMiddleware, usernameMiddleware } from "../middleware/auth.js";

const router = Router();

const adminOnly = (req, res, next) => {
  if (req.user?.role === "Admin" || req.user?.username === "admin") return next();
  return res.status(403).json({ message: "Chi tai khoan admin moi co quyen xoa" });
};

router.use(authMiddleware, usernameMiddleware("baogia", "admin"));

const parseNumber = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const raw = String(value ?? "").trim();
  if (!raw) return 0;
  let text = raw.replace(/[^\d,.-]/g, "");
  if (!text) return 0;
  const hasDot = text.includes(".");
  const hasComma = text.includes(",");
  if (hasDot && hasComma) {
    if (text.lastIndexOf(",") > text.lastIndexOf(".")) text = text.replace(/\./g, "").replace(",", ".");
    else text = text.replace(/,/g, "");
  } else if (hasComma) {
    const parts = text.split(",");
    text = parts.length === 2 && parts[1].length <= 2 ? `${parts[0].replace(/\./g, "")}.${parts[1]}` : text.replace(/,/g, "");
  } else if (hasDot) {
    const parts = text.split(".");
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) text = text.replace(/\./g, "");
  }
  const num = Number.parseFloat(text);
  return Number.isFinite(num) ? num : 0;
};

const normalizeItem = (item) => ({
  line: String(item.line || "").trim().toUpperCase(),
  container_no: String(item.containerNo || item.container_no || "").trim().toUpperCase(),
  sztp: String(item.sztp || "").trim(),
  ngay_sc: String(item.ngaySc || item.ngay_sc || "").trim(),
  tien_hang: parseNumber(item.tienHang ?? item.tien_hang),
  tien_hung_thinh: parseNumber(item.tienHungThinh ?? item.tien_hung_thinh),
  remark: String(item.remark || "").trim(),
});
const mapItem = (r) => r && ({ _id: r.id, id: r.id, line: r.line || "", containerNo: r.container_no || "", sztp: r.sztp || "", ngaySc: r.ngay_sc || "", tienHang: Number(r.tien_hang || 0), tienHungThinh: Number(r.tien_hung_thinh || 0), remark: r.remark || "", order: r.order || 0, outputId: r.output_id || null, outputAt: r.output_at || null, createdAt: r.created_at, updatedAt: r.updated_at });
const mapHistory = (r, withItems = false) => r && ({ _id: r.id, id: r.id, period: r.period || "", count: r.count || 0, totalHang: Number(r.total_hang || 0), totalHung: Number(r.total_hung || 0), ...(withItems ? { items: r.items || [] } : {}), createdAt: r.created_at, updatedAt: r.updated_at });

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
const parseDdMmYyyy = (value) => {
  const match = String(value || "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
};
const formatPeriodDate = (date) => `${String(date.getDate()).padStart(2, "0")}.${String(date.getMonth() + 1).padStart(2, "0")}`;
const derivePeriod = (items) => {
  const dates = items.map(item => parseDdMmYyyy(item.ngaySc || item.ngay_sc)).filter(Boolean).sort((a,b)=>a-b);
  if (!dates.length) return "";
  const first = dates[0]; const last = dates[dates.length-1];
  if (first.getTime() === last.getTime()) return formatPeriodDate(first);
  return `${formatPeriodDate(first)} - ${formatPeriodDate(last)}`;
};

router.get("/produced", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const map = new Map();
    const { data: histories } = await sb.from("sl_sc_pad_histories").select("id,period,items").order("created_at", { ascending: true });
    for (const history of histories || []) {
      for (const it of (history.items || [])) {
        if (!it.containerNo) continue;
        const key = `${it.line || ""}|${it.containerNo || ""}`;
        map.set(key, { key, line: it.line || "", containerNo: it.containerNo || "", outputId: history.id, period: history.period || "", tienHang: round2(it.tienHang), tienHungThinh: round2(it.tienHungThinh) });
      }
    }
    const { data: docs } = await sb.from("sl_sc_pad").select("line,container_no,output_id,tien_hang,tien_hung_thinh").not("output_id", "is", null);
    const ids = [...new Set((docs || []).map(d => String(d.output_id)))];
    const periodMap = new Map();
    if (ids.length) {
      const { data: hs } = await sb.from("sl_sc_pad_histories").select("id,period").in("id", ids);
      for (const h of hs || []) periodMap.set(String(h.id), h.period || "");
    }
    for (const d of docs || []) {
      const key = `${d.line || ""}|${d.container_no || ""}`;
      if (map.has(key)) continue;
      map.set(key, { key, line: d.line || "", containerNo: d.container_no || "", outputId: d.output_id, period: periodMap.get(String(d.output_id)) || "", tienHang: round2(d.tien_hang), tienHungThinh: round2(d.tien_hung_thinh) });
    }
    res.json([...map.values()]);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("sl_sc_pad").select("*").is("output_id", null).order("order", { ascending: true }).order("created_at", { ascending: true });
    if (error) throw error;
    res.json((data || []).map(mapItem));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/history", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("sl_sc_pad_histories").select("id,period,count,total_hang,total_hung,created_at,updated_at").order("created_at", { ascending: false });
    if (error) throw error;
    res.json((data || []).map(r => mapHistory(r, false)));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/history/:id", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("sl_sc_pad_histories").select("*").eq("id", req.params.id).maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Khong tim thay lich su san luong" });
    res.json(mapHistory(data, true));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put("/history/:id", authMiddleware, async (req, res) => {
  try {
    const { period, items } = req.body;
    const sb = assertSupabase();
    const { data: history } = await sb.from("sl_sc_pad_histories").select("*").eq("id", req.params.id).maybeSingle();
    if (!history) return res.status(404).json({ message: "Khong tim thay lich su san luong" });
    const update = {};
    if (typeof period === "string" && period.trim()) update.period = period.trim();
    if (items !== undefined) {
      if (!Array.isArray(items)) return res.status(400).json({ message: "Du lieu container khong hop le" });
      const normalized = items.map(item => {
        const n = normalizeItem(item);
        return { line: n.line, containerNo: n.container_no, sztp: n.sztp, ngaySc: n.ngay_sc, tienHang: n.tien_hang, tienHungThinh: n.tien_hung_thinh, remark: n.remark };
      }).filter(item => item.containerNo);
      update.items = normalized;
      update.count = normalized.length;
      update.total_hang = round2(normalized.reduce((sum, item) => sum + item.tienHang, 0));
      update.total_hung = round2(normalized.reduce((sum, item) => sum + item.tienHungThinh, 0));
    }
    if (!Object.keys(update).length) return res.status(400).json({ message: "Khong co du lieu can cap nhat" });
    const { data, error } = await sb.from("sl_sc_pad_histories").update(update).eq("id", history.id).select().single();
    if (error) throw error;
    res.json(mapHistory(data, true));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.delete("/history/:id", authMiddleware, adminOnly, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data: history } = await sb.from("sl_sc_pad_histories").select("id").eq("id", req.params.id).maybeSingle();
    if (!history) return res.status(404).json({ message: "Khong tim thay lich su san luong" });
    await sb.from("sl_sc_pad").update({ output_id: null, output_at: null }).eq("output_id", history.id);
    await sb.from("sl_sc_pad_histories").delete().eq("id", history.id);
    res.json({ message: "Da xoa ky san luong", restored: true });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/output", authMiddleware, adminOnly, async (req, res) => {
  try {
    const { ids, period } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ message: "Chua chon du lieu de tao san luong" });
    if (!String(period || "").trim()) return res.status(400).json({ message: "Vui long chon khoang ngay SC truoc khi tao san luong" });
    const sb = assertSupabase();
    const { data: docs, error } = await sb.from("sl_sc_pad").select("*").in("id", ids).is("output_id", null).order("order", { ascending: true }).order("created_at", { ascending: true });
    if (error) throw error;
    if (!docs || !docs.length) return res.status(400).json({ message: "Khong con du lieu chua tao san luong" });
    const items = docs.map(doc => ({ line: doc.line || "", containerNo: doc.container_no || "", sztp: doc.sztp || "", ngaySc: doc.ngay_sc || "", tienHang: round2(doc.tien_hang), tienHungThinh: round2(doc.tien_hung_thinh), remark: doc.remark || "" }));
    const totalHang = round2(items.reduce((sum, item) => sum + item.tienHang, 0));
    const totalHung = round2(items.reduce((sum, item) => sum + item.tienHungThinh, 0));
    const { data: history, error: hErr } = await sb.from("sl_sc_pad_histories").insert({ period: String(period || "").trim() || derivePeriod(items), count: items.length, total_hang: totalHang, total_hung: totalHung, items }).select().single();
    if (hErr) throw hErr;
    await sb.from("sl_sc_pad").update({ output_id: history.id, output_at: new Date().toISOString() }).in("id", docs.map(d => d.id));
    res.status(201).json(mapHistory(history, true));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/import", authMiddleware, async (req, res) => {
  try {
    const { items } = req.body;
    if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ message: "Khong co du lieu de nhap" });
    const uniqueMap = new Map();
    for (const raw of items) {
      const item = normalizeItem(raw);
      if (!item.container_no) continue;
      const mode = raw.mode === "update" ? "update" : "new";
      const updateMoney = raw.updateMoney !== false;
      const updateTienHang = updateMoney && raw.updateTienHang !== false;
      const updateTienHungThinh = updateMoney && raw.updateTienHungThinh !== false;
      uniqueMap.set(`${item.line}|${item.container_no}`, { ...item, mode, updateMoney, updateTienHang, updateTienHungThinh });
    }
    const normalized = [...uniqueMap.values()];
    if (!normalized.length) return res.status(400).json({ message: "Khong co dong du lieu hop le" });
    const sb = assertSupabase();
    const nos = [...new Set(normalized.map(i => i.container_no))];
    const { data: existingDocs } = await sb.from("sl_sc_pad").select("*").in("container_no", nos);
    const existingMap = new Map((existingDocs || []).map(doc => [`${doc.line || ""}|${doc.container_no || ""}`, doc]));
    const { data: histories } = await sb.from("sl_sc_pad_histories").select("id,period,items").order("created_at", { ascending: true });
    const historyMap = new Map();
    for (const history of histories || []) for (const it of (history.items || [])) {
      if (!it.containerNo) continue;
      historyMap.set(`${it.line || ""}|${it.containerNo || ""}`, { historyId: history.id, item: it, history });
    }
    const { data: maxOrderDoc } = await sb.from("sl_sc_pad").select("order").order("order", { ascending: false }).limit(1).maybeSingle();
    let nextOrder = (maxOrderDoc?.order || 0) + 1;
    let inserted = 0, updated = 0, producedNew = 0, producedUpdated = 0;
    const touchedHistoryIds = new Set();

    const insertDoc = (item, outputId) => ({ line: item.line, container_no: item.container_no, sztp: item.sztp, ngay_sc: item.ngay_sc, tien_hang: item.tien_hang, tien_hung_thinh: item.tien_hung_thinh, remark: item.remark || "", order: nextOrder++, output_id: outputId, output_at: outputId ? new Date().toISOString() : null });
    for (const item of normalized) {
      const setFields = { sztp: item.sztp, ngay_sc: item.ngay_sc };
      if (item.updateTienHang) setFields.tien_hang = item.tien_hang;
      if (item.updateTienHungThinh) setFields.tien_hung_thinh = item.tien_hung_thinh;
      if (item.remark) setFields.remark = item.remark;
      const key = `${item.line}|${item.container_no}`;
      const existing = existingMap.get(key);
      const historyEntry = historyMap.get(key);

      if (historyEntry) {
        if (item.mode === "update") {
          if (existing) await sb.from("sl_sc_pad").update(setFields).eq("id", existing.id);
          else await sb.from("sl_sc_pad").insert(insertDoc(item, historyEntry.historyId));
          // update history item
          const h = historyEntry.history;
          let index = (h.items || []).findIndex(it => it.containerNo === item.container_no && (it.line || "") === item.line);
          if (index < 0) index = (h.items || []).findIndex(it => it.containerNo === item.container_no);
          if (index >= 0) {
            const target = { ...h.items[index], sztp: item.sztp, ngaySc: item.ngay_sc };
            if (item.updateMoney !== false) {
              if (item.updateTienHang !== false) target.tienHang = item.tien_hang;
              if (item.updateTienHungThinh !== false) target.tienHungThinh = item.tien_hung_thinh;
            }
            if (item.remark) target.remark = item.remark;
            h.items[index] = target;
            touchedHistoryIds.add(h.id);
          }
          producedUpdated++;
        } else {
          if (existing) await sb.from("sl_sc_pad").update({ ...setFields, output_id: null, output_at: null, order: nextOrder++ }).eq("id", existing.id);
          else await sb.from("sl_sc_pad").insert(insertDoc(item, null));
          producedNew++;
        }
        continue;
      }

      if (!existing) { await sb.from("sl_sc_pad").insert(insertDoc(item, null)); inserted++; continue; }
      if (!existing.output_id) { await sb.from("sl_sc_pad").update(setFields).eq("id", existing.id); updated++; continue; }
      if (item.mode === "update") {
        await sb.from("sl_sc_pad").update(setFields).eq("id", existing.id);
        // update that history
        const h = (histories || []).find(x => x.id === existing.output_id);
        if (h) {
          let index = (h.items || []).findIndex(it => it.containerNo === item.container_no && (it.line || "") === item.line);
          if (index < 0) index = (h.items || []).findIndex(it => it.containerNo === item.container_no);
          if (index >= 0) {
            const target = { ...h.items[index], sztp: item.sztp, ngaySc: item.ngay_sc };
            if (item.updateMoney !== false) { if (item.updateTienHang !== false) target.tienHang = item.tien_hang; if (item.updateTienHungThinh !== false) target.tienHungThinh = item.tien_hung_thinh; }
            if (item.remark) target.remark = item.remark;
            h.items[index] = target; touchedHistoryIds.add(h.id);
          }
        }
        producedUpdated++;
      } else {
        await sb.from("sl_sc_pad").update({ ...setFields, output_id: null, output_at: null, order: nextOrder++ }).eq("id", existing.id);
        producedNew++;
      }
    }

    for (const hid of touchedHistoryIds) {
      const h = (histories || []).find(x => x.id === hid);
      if (!h) continue;
      const itemsArr = h.items || [];
      await sb.from("sl_sc_pad_histories").update({
        items: itemsArr, count: itemsArr.length,
        total_hang: round2(itemsArr.reduce((s, it) => s + (Number(it.tienHang) || 0), 0)),
        total_hung: round2(itemsArr.reduce((s, it) => s + (Number(it.tienHungThinh) || 0), 0)),
      }).eq("id", hid);
    }

    const { data: all } = await sb.from("sl_sc_pad").select("*").is("output_id", null).order("order", { ascending: true }).order("created_at", { ascending: true });
    res.json({ inserted, updated, producedNew, producedUpdated, total: (all || []).length, items: (all || []).map(mapItem) });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/", authMiddleware, async (req, res) => {
  try {
    const item = normalizeItem(req.body);
    if (!item.container_no) return res.status(400).json({ message: "Thieu so container" });
    const sb = assertSupabase();
    const { data: existing } = await sb.from("sl_sc_pad").select("id").eq("line", item.line).eq("container_no", item.container_no).maybeSingle();
    let data, error;
    if (existing) ({ data, error } = await sb.from("sl_sc_pad").update(item).eq("id", existing.id).select().single());
    else {
      const { data: maxOrderDoc } = await sb.from("sl_sc_pad").select("order").order("order", { ascending: false }).limit(1).maybeSingle();
      ({ data, error } = await sb.from("sl_sc_pad").insert({ ...item, order: (maxOrderDoc?.order || 0) + 1 }).select().single());
    }
    if (error) throw error;
    res.status(201).json(mapItem(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/delete-many", authMiddleware, adminOnly, async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ message: "Chua chon dong de xoa" });
    const sb = assertSupabase();
    const { data, error } = await sb.from("sl_sc_pad").delete().in("id", ids).select("id");
    if (error) throw error;
    res.json({ deleted: (data || []).length });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put("/:id", authMiddleware, async (req, res) => {
  try {
    const item = normalizeItem(req.body);
    if (!item.container_no) return res.status(400).json({ message: "Thieu so container" });
    const sb = assertSupabase();
    const { data, error } = await sb.from("sl_sc_pad").update(item).eq("id", req.params.id).select().maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Khong tim thay dong du lieu" });
    res.json(mapItem(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.delete("/:id", authMiddleware, adminOnly, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("sl_sc_pad").delete().eq("id", req.params.id).select("id").maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Khong tim thay dong du lieu" });
    res.json({ message: "Da xoa" });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

export default router;
