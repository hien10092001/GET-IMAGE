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
function keywordMatch(remark, keys) {
  if (!keys.length) return false;
  const normalized = normalizeText(remark);
  return keys.some((k) => {
    const kw = String(k).toUpperCase().trim();
    if (!kw) return false;
    return normalized.includes(normalizeText(kw));
  });
}

const newId = () => crypto.randomUUID();
const mapList = (r) => r && ({ _id: r.id, id: r.id, name: r.name, shippingLine: r.shipping_line || "", items: (r.items || []).map(it => ({ ...it, _id: it._id || it.id })), createdBy: r.created_by || "", createdAt: r.created_at, updatedAt: r.updated_at });

router.get("/", authMiddleware, async (req, res) => {
  try {
    const { dateFrom, dateTo } = req.query;
    const sb = assertSupabase();
    let q = sb.from("shipping_lists").select("*").order("created_at", { ascending: false });
    if (dateFrom) q = q.gte("created_at", `${dateFrom}T00:00:00`);
    if (dateTo) {
      const end = new Date(`${dateTo}T00:00:00`); end.setDate(end.getDate() + 1);
      const pad = (n) => String(n).padStart(2, "0");
      q = q.lt("created_at", `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}T00:00:00`);
    }
    const { data, error } = await q;
    if (error) throw error;
    res.json((data || []).map(mapList));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/by-nos", authMiddleware, async (req, res) => {
  try {
    const nos = [...new Set((req.body?.containerNos || []).map((n) => String(n || "").toUpperCase().trim()).filter(Boolean))];
    if (!nos.length) return res.json({});
    const wanted = new Set(nos);
    const sb = assertSupabase();
    const { data: lists, error } = await sb.from("shipping_lists").select("id,name,items");
    if (error) throw error;
    const map = {};
    (lists || []).forEach((sl) => {
      (sl.items || []).forEach((item) => {
        const cn = String(item.containerNo || "").toUpperCase().trim();
        if (!cn || !wanted.has(cn)) return;
        if (!map[cn]) map[cn] = [];
        if (!map[cn].includes(sl.name)) map[cn].push(sl.name);
      });
    });
    res.json(map);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/", authMiddleware, async (req, res) => {
  try {
    const { name, shippingLine, items } = req.body;
    if (!name || !items || !items.length) return res.status(400).json({ message: "Thieu ten list hoac danh sach container" });
    const sb = assertSupabase();
    const payload = {
      name,
      shipping_line: shippingLine || "",
      items: items.map((i) => ({
        _id: newId(),
        containerNo: (i.containerNo || "").toUpperCase().trim(),
        shippingLine: i.shippingLine || "",
        size: i.size || "",
        year: i.year || "",
        remark: i.remark || "",
        dsc: i.dsc || "",
        choHtxnDvs: i.choHtxnDvs || "",
        sc: i.sc || "",
        vsDvs: i.vsDvs || "",
        xuLiLai: i.xuLiLai || "",
      })),
      created_by: req.user.username,
    };
    const { data, error } = await sb.from("shipping_lists").insert(payload).select().single();
    if (error) throw error;
    res.status(201).json(mapList(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/:id", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data: list, error } = await sb.from("shipping_lists").select("*").eq("id", req.params.id).maybeSingle();
    if (error) throw error;
    if (!list) return res.status(404).json({ message: "Khong tim thay" });

    const { data: cls } = await sb.from("classifications").select("*").eq("key", "main").maybeSingle();
    const dscKeys = cls?.dsc || [];
    const xuLiKeys = cls?.xu_li || [];
    const vsKeys = cls?.vs || [];

    const containerNos = (list.items || []).map((i) => i.containerNo).filter(Boolean);
    const { data: locks } = await sb.from("production_locks").select("date,items");
    const lockInfo = {};
    (locks || []).forEach((lock) => {
      (lock.items || []).forEach((item) => {
        if (!item.containerNo || !containerNos.includes(item.containerNo)) return;
        const cn = item.containerNo;
        if (!lockInfo[cn]) lockInfo[cn] = { locked: false, dsc: "", choHtxnDvs: "", sc: "", vsDvs: "", xuLiLai: "" };
        lockInfo[cn].locked = true;
        const remark = item.remark || "";
        if (keywordMatch(remark, dscKeys)) {
          lockInfo[cn].dsc = appendDate(lockInfo[cn].dsc, lock.date);
          lockInfo[cn].choHtxnDvs = appendDate(lockInfo[cn].choHtxnDvs, lock.date);
          lockInfo[cn].sc = appendDate(lockInfo[cn].sc, lock.date);
        }
        if (keywordMatch(remark, xuLiKeys)) lockInfo[cn].xuLiLai = appendDate(lockInfo[cn].xuLiLai, lock.date);
        if (keywordMatch(remark, vsKeys)) lockInfo[cn].vsDvs = appendDate(lockInfo[cn].vsDvs, lock.date);
      });
    });

    const itemsWithStatus = (list.items || []).map((i) => {
      const info = lockInfo[i.containerNo];
      return { ...i, _id: i._id || i.id, locked: info ? info.locked : false, dsc: i.dsc || info?.dsc, choHtxnDvs: i.choHtxnDvs || info?.choHtxnDvs, sc: i.sc || info?.sc, vsDvs: i.vsDvs || info?.vsDvs, xuLiLai: i.xuLiLai || info?.xuLiLai };
    });
    res.json({ ...mapList(list), items: itemsWithStatus });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    await sb.from("shipping_lists").delete().eq("id", req.params.id);
    res.json({ message: "Da xoa" });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put("/:id/items", authMiddleware, async (req, res) => {
  try {
    const { updates } = req.body;
    if (!updates || !updates.length) return res.status(400).json({ message: "Danh sach cap nhat trong" });
    const sb = assertSupabase();
    const { data: list } = await sb.from("shipping_lists").select("*").eq("id", req.params.id).maybeSingle();
    if (!list) return res.status(404).json({ message: "Khong tim thay" });
    const items = (list.items || []).map((item) => {
      const u = updates.find((x) => String(x._id) === String(item._id || item.id));
      if (!u) return item;
      const next = { ...item };
      if (u.year !== undefined) next.year = u.year;
      if (u.dsc !== undefined) next.dsc = u.dsc;
      if (u.choHtxnDvs !== undefined) next.choHtxnDvs = u.choHtxnDvs;
      if (u.sc !== undefined) next.sc = u.sc;
      if (u.vsDvs !== undefined) next.vsDvs = u.vsDvs;
      if (u.xuLiLai !== undefined) next.xuLiLai = u.xuLiLai;
      return next;
    });
    const { data, error } = await sb.from("shipping_lists").update({ items }).eq("id", list.id).select().single();
    if (error) throw error;
    res.json(mapList(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.delete("/:id/items/:itemId", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data: list } = await sb.from("shipping_lists").select("*").eq("id", req.params.id).maybeSingle();
    if (!list) return res.status(404).json({ message: "Khong tim thay" });
    const items = (list.items || []).filter((it) => String(it._id || it.id) !== String(req.params.itemId));
    const { data, error } = await sb.from("shipping_lists").update({ items }).eq("id", list.id).select().single();
    if (error) throw error;
    res.json(mapList(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

export default router;
