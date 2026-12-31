import { Router } from "express";
import { assertSupabase } from "../supabase.js";
import { authMiddleware, roleMiddleware } from "../middleware/auth.js";

const router = Router();
router.use(authMiddleware, roleMiddleware("Admin"));

const TABLES = [
  "users",
  "containers",
  "depots",
  "shipping_lists",
  "production_locks",
  "san_luong_tabs",
  "san_luong_ht",
  "eor_histories",
  "references_data",
  "classifications",
  "sl_sc_pad_histories",
  "sl_sc_pad",
  "todos",
  "tariff_files",
  "tariff_translations",
];

async function fetchAll(sb, table) {
  const pageSize = 1000;
  let from = 0;
  const all = [];
  while (true) {
    const { data, error } = await sb.from(table).select("*").range(from, from + pageSize - 1);
    if (error) throw error;
    const rows = data || [];
    all.push(...rows);
    if (rows.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

router.get("/download", async (_req, res) => {
  try {
    const sb = assertSupabase();
    const data = {};
    for (const table of TABLES) {
      data[table] = await fetchAll(sb, table);
    }
    const payload = {
      meta: {
        app: "get-image",
        type: "full-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        tables: TABLES,
        counts: Object.fromEntries(TABLES.map((t) => [t, data[t].length])),
      },
      data,
    };
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    const name = `backup-get-image-${stamp}.json`;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    res.send(JSON.stringify(payload));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
