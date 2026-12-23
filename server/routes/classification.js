import { Router } from "express";
import { assertSupabase } from "../supabase.js";
import { authMiddleware, roleMiddleware } from "../middleware/auth.js";

const router = Router();
router.use(authMiddleware, roleMiddleware("Admin"));

const map = (r) => r && ({ _id: r.id, id: r.id, key: r.key, dsc: r.dsc || [], xuLi: r.xu_li || [], vs: r.vs || [], createdAt: r.created_at, updatedAt: r.updated_at });

router.get("/", async (_req, res) => {
  try {
    const sb = assertSupabase();
    let { data } = await sb.from("classifications").select("*").eq("key", "main").maybeSingle();
    if (!data) {
      const ins = await sb.from("classifications").insert({ key: "main", dsc: [], xu_li: [], vs: [] }).select().single();
      data = ins.data;
    }
    res.json(map(data));
  } catch (e) { res.status(500).json({ message: e.message }); }
});

router.put("/", authMiddleware, async (req, res) => {
  try {
    const { dsc, xuLi, vs } = req.body;
    const sb = assertSupabase();
    const { data, error } = await sb.from("classifications").upsert({
      key: "main", dsc: dsc || [], xu_li: xuLi || [], vs: vs || []
    }, { onConflict: "key" }).select().single();
    if (error) throw error;
    res.json(map(data));
  } catch (e) { res.status(500).json({ message: e.message }); }
});

export default router;
