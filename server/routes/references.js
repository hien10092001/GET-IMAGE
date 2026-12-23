import { Router } from "express";
import { assertSupabase } from "../supabase.js";
import { authMiddleware } from "../middleware/auth.js";

const router = Router();

router.get("/:scope/:type", async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data } = await sb.from("references_data").select("*").eq("scope", req.params.scope).eq("type", req.params.type).maybeSingle();
    res.json({ items: data?.items || [] });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

router.put("/:scope/:type", authMiddleware, async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const sb = assertSupabase();
    const { data, error } = await sb.from("references_data").upsert({
      scope: req.params.scope, type: req.params.type, items
    }, { onConflict: "scope,type" }).select().single();
    if (error) throw error;
    res.json({ items: data.items || [] });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

export default router;
