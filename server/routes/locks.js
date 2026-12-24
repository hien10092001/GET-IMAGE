import { Router } from "express";
import { assertSupabase } from "../supabase.js";
import { authMiddleware, roleMiddleware } from "../middleware/auth.js";
import crypto from "node:crypto";

const router = Router();
router.use(authMiddleware, roleMiddleware("Admin"));

function appendDate(current, newDate) {
  if (!current) return newDate;
  const dates = String(current).split(", ").map((d) => d.trim()).filter(Boolean);
  if (dates.includes(newDate)) return String(current);
  return String(current) + ", " + newDate;
}
function normalizeText(str) {
  return " " + String(str || "").toUpperCase().trim().replace(/[.,;:!?()\/\\\-_]+/g, " ").replace(/\s+/g, " ") + " ";
}
function getKeywordMatch(remark, keys) {
  if (!keys.length) return false;
  const normalized = normalizeText(remark);
  return keys.some((k) => {
    const kw = String(k).toUpperCase().trim();
    if (!kw) return false;
    return normalized.includes(normalizeText(kw));
  });
}

async function updateShippingListFromLock(items, lockDate) {
  const sb = assertSupabase();
  const { data: cls } = await sb.from("classifications").select("*").eq("key", "main").maybeSingle();
  const dscKeys = cls?.dsc || [];
  const xuLiKeys = cls?.xu_li || [];
  const vsKeys = cls?.vs || [];
  for (const item of items) {
    const cn = item.containerNo;
    const remark = item.remark || "";
    // find lists containing this container
    const { data: lists } = await sb.from("shipping_lists").select("*");
    for (const list of (lists || [])) {
      const itemsArr = Array.isArray(list.items) ? [...list.items] : [];
      const idx = itemsArr.findIndex((i) => i.containerNo === cn);
      if (idx < 0) continue;
      const listItem = { ...itemsArr[idx] };
      let changed = false;
      if (item.remark && item.remark !== listItem.remark) { listItem.remark = item.remark; changed = true; }
      if (item.year) { listItem.year = item.year; changed = true; }
      if (getKeywordMatch(remark, vsKeys)) { listItem.vsDvs = appendDate(listItem.vsDvs, lockDate); changed = true; }
      if (getKeywordMatch(remark, xuLiKeys)) { listItem.xuLiLai = appendDate(listItem.xuLiLai, lockDate); changed = true; }
      if (getKeywordMatch(remark, dscKeys)) {
        listItem.dsc = appendDate(listItem.dsc, lockDate);
        listItem.choHtxnDvs = appendDate(listItem.choHtxnDvs, lockDate);
        listItem.sc = appendDate(listItem.sc, lockDate);
        changed = true;
      }
      if (changed) { itemsArr[idx] = listItem; await sb.from("shipping_lists").update({ items: itemsArr }).eq("id", list.id); }
    }
  }
}

const mapLock = (r) => r && ({ _id: r.id, id: r.id, date: r.date, shift: r.shift, type: r.type, items: r.items || [], createdBy: r.created_by, createdAt: r.created_at, updatedAt: r.updated_at });

function mergeItems(existing, incoming) {
  const map = new Map();
  (existing || []).forEach((item) => map.set(item.containerNo, item));
  (incoming || []).forEach((item) => { if (!map.has(item.containerNo)) map.set(item.containerNo, item); });
  return [...map.values()];
}

router.get("/", authMiddleware, async (req, res) => {
  try {
    const { date, dateFrom, dateTo, shift, search, shippingLine, size, year, location, type } = req.query;
    const sb = assertSupabase();
    let q = sb.from("production_locks").select("*");
    if (date) q = q.eq("date", date);
    else { if (dateFrom) q = q.gte("date", dateFrom); if (dateTo) q = q.lte("date", dateTo); }
    if (shift) q = q.eq("shift", shift);
    if (type) q = q.eq("type", type);
    q = q.order("date", { ascending: false }).order("shift", { ascending: false });
    const { data, error } = await q;
    if (error) throw error;
    let locks = (data || []).map(mapLock);
    // filter by item fields in JS (matches original semantics: lock doc has matching item)
    const hasItemFilter = search || shippingLine || size || year || location;
    if (hasItemFilter) {
      locks = locks.filter((lock) => (lock.items || []).some((item) => {
        if (search && !String(item.containerNo||"").toLowerCase().includes(String(search).toLowerCase())) return false;
        if (shippingLine && !String(item.shippingLine||"").toLowerCase().includes(String(shippingLine).toLowerCase())) return false;
        if (size && !String(item.size||"").toLowerCase().includes(String(size).toLowerCase())) return false;
        if (year && !String(item.year||"").toLowerCase().includes(String(year).toLowerCase())) return false;
        if (location && !String(item.location||"").toLowerCase().includes(String(location).toLowerCase())) return false;
        return true;
      }));
    }
    res.json(locks);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/", authMiddleware, async (req, res) => {
  try {
    const { date, shift, items, containerIds, depotIds, type } = req.body;
    if (!date || !shift) return res.status(400).json({ message: "Thieu ngay hoac ca" });
    const lockType = type || (depotIds?.length ? "depot" : "container");
    const sb = assertSupabase();
    const { data: existing } = await sb.from("production_locks").select("*").eq("date", date).eq("shift", shift).eq("type", lockType).maybeSingle();
    const incoming = (items || []).map((it) => ({ ...it, _id: it._id || crypto.randomUUID() }));
    let lock;
    if (existing) {
      const merged = mergeItems(existing.items || [], incoming);
      const { data, error } = await sb.from("production_locks").update({ items: merged, created_by: req.user.username }).eq("id", existing.id).select().single();
      if (error) throw error; lock = data;
    } else {
      const { data, error } = await sb.from("production_locks").insert({ date, shift, type: lockType, created_by: req.user.username, items: incoming }).select().single();
      if (error) throw error; lock = data;
    }
    if (items && items.length) {
      if (depotIds && depotIds.length) {
        await sb.from("depots").update({ locked: true }).in("id", depotIds);
      } else if (containerIds && containerIds.length) {
        await sb.from("containers").update({ locked: true }).in("id", containerIds);
      } else {
        const containerNos = [...new Set(items.map((i) => i.containerNo).filter(Boolean))];
        if (containerNos.length) await sb.from("containers").update({ locked: true }).in("container_no", containerNos);
      }
      updateShippingListFromLock(items, date).catch((err) => console.error("updateShippingListFromLock error:", err));
    }
    res.status(201).json(mapLock(lock));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put("/:id/items", authMiddleware, async (req, res) => {
  try {
    const { items } = req.body;
    if (!items || !items.length) return res.status(400).json({ message: "Danh sach items trong" });
    const sb = assertSupabase();
    const { data: lock } = await sb.from("production_locks").select("*").eq("id", req.params.id).maybeSingle();
    if (!lock) return res.status(404).json({ message: "Khong tim thay lock" });
    const normalized = (items || []).map((it) => ({ ...it, _id: it._id || crypto.randomUUID() }));
    const merged = mergeItems(lock.items || [], normalized);
    const { data, error } = await sb.from("production_locks").update({ items: merged }).eq("id", lock.id).select().single();
    if (error) throw error;
    const containerNos = [...new Set(items.map((i) => i.containerNo).filter(Boolean))];
    if (containerNos.length) await sb.from("containers").update({ locked: true }).in("container_no", containerNos);
    updateShippingListFromLock(items, lock.date).catch((err) => console.error("updateShippingListFromLock error:", err));
    res.json(mapLock(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put("/:id/items/:itemId", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data: lock } = await sb.from("production_locks").select("*").eq("id", req.params.id).maybeSingle();
    if (!lock) return res.status(404).json({ message: "Khong tim thay" });

    const items = (lock.items || []).map((it) => ({ ...it }));
    let targetIdx = items.findIndex((it) => String(it._id) === String(req.params.itemId));
    // Fallback for legacy items missing _id (match by current payload identity)
    if (targetIdx < 0) {
      const bodyCn = String(req.body?.containerNo || "").toUpperCase();
      const bodySize = String(req.body?.size || "");
      const bodyLine = String(req.body?.shippingLine || "");
      targetIdx = items.findIndex((it) => !it._id && String(it.containerNo || "").toUpperCase() === bodyCn && String(it.size || "") === bodySize && String(it.shippingLine || "") === bodyLine);
    }
    if (targetIdx < 0) return res.status(404).json({ message: "Khong tim thay" });

    const nextId = items[targetIdx]._id || String(req.params.itemId) || crypto.randomUUID();
    items[targetIdx] = { ...items[targetIdx], ...req.body, _id: nextId };

    const { data, error } = await sb.from("production_locks").update({ items }).eq("id", lock.id).select().single();
    if (error) throw error;
    res.json(mapLock(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.delete("/:id/items/:itemId", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data: lock } = await sb.from("production_locks").select("*").eq("id", req.params.id).maybeSingle();
    if (!lock) return res.status(404).json({ message: "Khong tim thay" });
    const item = (lock.items || []).find((it) => String(it._id) === String(req.params.itemId));
    if (!item) return res.status(404).json({ message: "Khong tim thay item" });
    const containerNo = item.containerNo;
    const items = (lock.items || []).filter((it) => String(it._id) !== String(req.params.itemId));
    const { data, error } = await sb.from("production_locks").update({ items }).eq("id", lock.id).select().single();
    if (error) throw error;
    if (containerNo) {
      const { data: still } = await sb.from("production_locks").select("id,items");
      const stillExists = (still || []).some((l) => (l.items || []).some((it) => it.containerNo === containerNo));
      if (!stillExists) await sb.from("containers").update({ locked: false }).eq("container_no", containerNo);
    }
    res.json(mapLock(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data: lock } = await sb.from("production_locks").select("*").eq("id", req.params.id).maybeSingle();
    if (!lock) return res.status(404).json({ message: "Khong tim thay" });
    const containerNos = [...new Set((lock.items || []).map((i) => i.containerNo).filter(Boolean))];
    await sb.from("production_locks").delete().eq("id", lock.id);
    const { data: allLocks } = await sb.from("production_locks").select("id,items");
    for (const containerNo of containerNos) {
      const stillExists = (allLocks || []).some((l) => (l.items || []).some((it) => it.containerNo === containerNo));
      if (!stillExists) await sb.from("containers").update({ locked: false }).eq("container_no", containerNo);
    }
    res.json({ message: "Da xoa" });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/frequencies", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("production_locks").select("items");
    if (error) throw error;
    const map = {};
    for (const lock of data || []) for (const item of (lock.items || [])) {
      if (!item.containerNo) continue;
      map[item.containerNo] = (map[item.containerNo] || 0) + 1;
    }
    res.json(map);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/container-data/:containerNo", authMiddleware, async (req, res) => {
  try {
    const needle = String(req.params.containerNo || "").toUpperCase();
    const sb = assertSupabase();
    const { data, error } = await sb.from("production_locks").select("items");
    if (error) throw error;
    const seen = new Set();
    const out = [];
    for (const lock of data || []) for (const item of (lock.items || [])) {
      const cn = String(item.containerNo || "").toUpperCase();
      if (!cn.startsWith(needle)) continue;
      const row = { containerNo: item.containerNo, shippingLine: item.shippingLine, size: item.size, year: item.year, location: item.location, bay: item.bay, remark: item.remark };
      const key = JSON.stringify(row);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(row);
      if (out.length >= 30) return res.json(out);
    }
    res.json(out);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/check-status", authMiddleware, async (req, res) => {
  try {
    const { containerNos } = req.body;
    if (!containerNos || !containerNos.length) return res.json({});
    const sb = assertSupabase();
    const { data, error } = await sb.from("production_locks").select("items");
    if (error) throw error;
    const lockedSet = new Set();
    for (const lock of data || []) for (const item of (lock.items || [])) if (item.containerNo) lockedSet.add(item.containerNo);
    const result = {};
    containerNos.forEach((no) => { result[no] = lockedSet.has(no); });
    res.json(result);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

export default router;
