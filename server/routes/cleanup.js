import { Router } from "express";
import { assertSupabase } from "../supabase.js";
import { authMiddleware } from "../middleware/auth.js";

const router = Router();

function deduplicateDates(str) {
  if (!str) return "";
  const dates = String(str).split(",").map((d) => d.trim()).filter(Boolean);
  return [...new Set(dates)].join(", ");
}

router.post("/dedup-locks", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data: locks, error } = await sb.from("production_locks").select("*");
    if (error) throw error;
    let totalRemoved = 0;
    let totalLocks = 0;
    for (const lock of locks || []) {
      const seen = new Set();
      const deduped = [];
      for (const item of lock.items || []) {
        const key = item.containerNo;
        if (!seen.has(key)) { seen.add(key); deduped.push(item); }
        else totalRemoved++;
      }
      if (deduped.length !== (lock.items || []).length) {
        await sb.from("production_locks").update({ items: deduped }).eq("id", lock.id);
        totalLocks++;
      }
    }
    res.json({ message: `Da don ${totalLocks} lock, xoa ${totalRemoved} item trung` });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/dedup-shipping-dates", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data: lists, error } = await sb.from("shipping_lists").select("*");
    if (error) throw error;
    let totalItems = 0;
    let totalLists = 0;
    for (const list of lists || []) {
      let changed = false;
      const items = (list.items || []).map((item) => {
        const next = { ...item };
        next.dsc = deduplicateDates(item.dsc);
        next.choHtxnDvs = deduplicateDates(item.choHtxnDvs);
        next.sc = deduplicateDates(item.sc);
        next.vsDvs = deduplicateDates(item.vsDvs);
        next.xuLiLai = deduplicateDates(item.xuLiLai);
        if (next.dsc !== (item.dsc||"") || next.choHtxnDvs !== (item.choHtxnDvs||"") || next.sc !== (item.sc||"") || next.vsDvs !== (item.vsDvs||"") || next.xuLiLai !== (item.xuLiLai||"")) {
          totalItems++; changed = true;
        }
        return next;
      });
      if (changed) { await sb.from("shipping_lists").update({ items }).eq("id", list.id); totalLists++; }
    }
    res.json({ message: `Da don ${totalLists} shipping list, sua ${totalItems} item` });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

export default router;
