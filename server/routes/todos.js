import { Router } from "express";
import { assertSupabase } from "../supabase.js";

const router = Router();
const map = (r) => r && ({ _id: r.id, id: r.id, title: r.title, completed: !!r.completed, date: r.date, session: r.session, createdAt: r.created_at, updatedAt: r.updated_at });

router.get("/", async (req, res) => {
  try {
    const sb = assertSupabase();
    let q = sb.from("todos").select("*").order("session", { ascending: true }).order("created_at", { ascending: true });
    if (req.query.date) q = q.eq("date", req.query.date);
    const { data, error } = await q;
    if (error) throw error;
    res.json((data || []).map(map));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/dates", async (_req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("todos").select("date,completed");
    if (error) throw error;
    const byDate = {};
    for (const r of data || []) {
      byDate[r.date] = byDate[r.date] || { date: r.date, total: 0, completed: 0 };
      byDate[r.date].total++;
      if (r.completed) byDate[r.date].completed++;
    }
    res.json(Object.values(byDate).sort((a,b) => b.date.localeCompare(a.date)));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/", async (req, res) => {
  try {
    const { title, date, session } = req.body;
    if (!title || !title.trim()) return res.status(400).json({ message: "Title is required" });
    const sb = assertSupabase();
    const { data, error } = await sb.from("todos").insert({
      title: title.trim(),
      date: date || new Date().toISOString().split("T")[0],
      session: session || "morning",
    }).select().single();
    if (error) throw error;
    res.status(201).json(map(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put("/:id", async (req, res) => {
  try {
    const { title, completed } = req.body;
    const update = {};
    if (title !== undefined) update.title = String(title).trim();
    if (completed !== undefined) update.completed = !!completed;
    const sb = assertSupabase();
    const { data, error } = await sb.from("todos").update(update).eq("id", req.params.id).select().maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Todo not found" });
    res.json(map(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.delete("/:id", async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("todos").delete().eq("id", req.params.id).select().maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Todo not found" });
    res.json({ message: "Deleted" });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

export default router;
