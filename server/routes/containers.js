import { Router } from "express";
import { assertSupabase } from "../supabase.js";
import { mapContainer } from "../db.js";
import { authMiddleware, optionalAuthMiddleware, roleMiddleware } from "../middleware/auth.js";

const router = Router();

const adminGuard = (req, res, next) => {
  authMiddleware(req, res, () => roleMiddleware("Admin")(req, res, next));
};

router.use((req, res, next) => {
  if (req.method === "GET" && req.path === "/") return next();
  return adminGuard(req, res, next);
});

const PUBLIC_FIELDS = ["_id", "containerNo", "shippingLine", "size", "year", "location", "remark", "bay", "locked", "createdAt", "_source"];

const escLike = (v = "") => String(v).replace(/[%_\\]/g, (m) => `\\${m}`);
const toDateKey = (value) => {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || "");
const hasAnyFilter = (params) => Object.values(params).some((v) => v !== undefined && v !== "");

function applyContainerFilters(q, params) {
  const { search, shippingLine, size, year, dateFrom, dateTo, location, remark, locked } = params;
  if (search) {
    const s = `%${escLike(search)}%`;
    q = q.or(`container_no.ilike.${s},shipping_line.ilike.${s},location.ilike.${s}`);
  }
  if (shippingLine) q = q.eq("shipping_line", shippingLine);
  if (size) q = q.eq("size", size);
  if (year) q = q.eq("year", year);
  if (location) q = q.ilike("location", `%${escLike(location)}%`);
  if (remark) q = q.ilike("remark", `%${escLike(remark)}%`);
  if (locked === undefined || locked === "") q = q.or("locked.is.null,locked.eq.false");
  else if (locked === "true") q = q.eq("locked", true);
  else if (locked === "false") q = q.eq("locked", false);
  if (dateFrom) q = q.gte("created_at", `${dateFrom}T00:00:00`);
  if (dateTo) {
    const end = new Date(`${dateTo}T00:00:00`);
    end.setDate(end.getDate() + 1);
    const pad = (n) => String(n).padStart(2, "0");
    q = q.lt("created_at", `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}T00:00:00`);
  }
  return q;
}

function matchLockItem(item, params) {
  const { search, shippingLine, size, year, location, remark } = params;
  const s = (search || "").toLowerCase();
  if (s) {
    const hit = [item.containerNo, item.shippingLine, item.location].some(v => String(v||"").toLowerCase().includes(s));
    if (!hit) return false;
  }
  if (shippingLine && String(item.shippingLine||"").toLowerCase() !== String(shippingLine).toLowerCase()) return false;
  if (size && String(item.size||"").toLowerCase() !== String(size).toLowerCase()) return false;
  if (year && String(item.year||"").toLowerCase() !== String(year).toLowerCase()) return false;
  if (location && !String(item.location||"").toLowerCase().includes(String(location).toLowerCase())) return false;
  if (remark && !String(item.remark||"").toLowerCase().includes(String(remark).toLowerCase())) return false;
  return true;
}

async function fetchLockItems(params) {
  const sb = assertSupabase();
  let q = sb.from("production_locks").select("*").eq("type", "container");
  const { dateFrom, dateTo } = params;
  if (isDay(dateFrom)) q = q.gte("date", dateFrom);
  if (isDay(dateTo)) q = q.lte("date", dateTo);
  const { data, error } = await q;
  if (error) throw error;
  const out = [];
  const seen = new Set();
  for (const lock of data || []) {
    for (const item of (lock.items || [])) {
      if (!matchLockItem(item, params)) continue;
      const row = {
        _id: String(item._id || `${lock.id}-${item.containerNo}`),
        lockId: String(lock.id),
        containerNo: item.containerNo,
        shippingLine: item.shippingLine,
        size: item.size,
        year: item.year || "",
        location: item.location,
        remark: item.remark,
        bay: item.bay,
        locked: true,
        lockDate: lock.date,
        lockShift: lock.shift,
        _source: "lock",
        createdAt: lock.date ? new Date(`${lock.date}T00:00:00`) : null,
      };
      const key = `${row.containerNo}|${row.lockDate}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(row);
    }
  }
  return out;
}

const mergeLockRows = (containers, lockItems, sortObj) => {
  const sortKey = Object.keys(sortObj)[0];
  const sortDir = sortObj[sortKey];
  const lockKeys = new Set(lockItems.map((item) => `${item.containerNo}|${item.lockDate}`));
  const containerRows = containers
    .filter((item) => !lockKeys.has(`${item.containerNo}|${toDateKey(item.createdAt)}`))
    .map((item) => ({ ...item, _source: "container" }));
  const data = [...containerRows, ...lockItems];
  data.sort((a, b) => {
    const av = a[sortKey]; const bv = b[sortKey];
    if (sortKey === "createdAt") return ((av ? new Date(av).getTime() : 0) - (bv ? new Date(bv).getTime() : 0)) * sortDir;
    if (typeof av === "string" && typeof bv === "string") return av.localeCompare(bv, "vi") * sortDir;
    if (av === bv) return 0;
    if (av == null) return 1 * sortDir;
    if (bv == null) return -1 * sortDir;
    return (av > bv ? 1 : -1) * sortDir;
  });
  return data;
};

async function attachShippingLists(data) {
  if (!data.length) return data;
  const nos = [...new Set(data.map((i) => i.containerNo).filter(Boolean))];
  if (!nos.length) return data.map(d => ({ ...d, shippingLists: [] }));
  const sb = assertSupabase();
  // fetch all shipping lists and map in JS (small dataset typical)
  const { data: lists, error } = await sb.from("shipping_lists").select("id,name,items");
  if (error) throw error;
  const map = {};
  for (const sl of lists || []) {
    for (const item of (sl.items || [])) {
      if (!nos.includes(item.containerNo)) continue;
      if (!map[item.containerNo]) map[item.containerNo] = [];
      if (!map[item.containerNo].some((e) => e._id === sl.id)) map[item.containerNo].push({ _id: sl.id, name: sl.name });
    }
  }
  return data.map((item) => ({ ...item, shippingLists: map[item.containerNo] || [] }));
}

router.post("/", authMiddleware, async (req, res) => {
  try {
    const { containerNo, shippingLine, size, year, bay, location, remark, createdAt, hinhIn, hinhSC, folderIn, folderSC, folderSC2 } = req.body;
    if (!containerNo) return res.status(400).json({ message: "Thieu Container No" });
    const payload = {
      container_no: String(containerNo).toUpperCase(),
      shipping_line: shippingLine || "", size: size || "", year: year || "",
      bay: bay || "", location: location || "", remark: remark || "",
      hinh_in: !!hinhIn, hinh_sc: !!hinhSC, folder_in: folderIn || "", folder_sc: folderSC || "", folder_sc2: folderSC2 || "",
      created_by: req.user.username,
    };
    if (createdAt) payload.created_at = new Date(createdAt).toISOString();
    const sb = assertSupabase();
    const { data, error } = await sb.from("containers").insert(payload).select().single();
    if (error) throw error;
    res.status(201).json(mapContainer(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/", optionalAuthMiddleware, async (req, res) => {
  try {
    const { search, shippingLine, size, year, dateFrom, dateTo, location, remark, locked, page = 1, limit = 20, sort = "createdAt", includeLocks } = req.query;
    const pageNum = Math.max(parseInt(page) || 1, 1);
    const limitNum = Math.max(parseInt(limit) || 20, 1);
    const skip = (pageNum - 1) * limitNum;
    const params = { search, shippingLine, size, year, dateFrom, dateTo, location, remark, locked };
    const mergeLocks = includeLocks === "1" || includeLocks === "true" || hasAnyFilter(params);
    const sortKey = sort.startsWith("-") ? sort.slice(1) : sort;
    const sortDir = sort.startsWith("-") ? -1 : 1;
    const sortObj = { [sortKey]: sortDir };
    const dbSortCol = ({ createdAt: "created_at", containerNo: "container_no", shippingLine: "shipping_line" }[sortKey] || "created_at");
    const asc = sortDir === 1;
    const sb = assertSupabase();

    let containers = [];
    let total = 0;
    if (mergeLocks) {
      let q = sb.from("containers").select("*");
      q = applyContainerFilters(q, params);
      q = q.order(dbSortCol, { ascending: asc });
      const { data, error } = await q;
      if (error) throw error;
      containers = (data || []).map(mapContainer);
    } else {
      let q = sb.from("containers").select("*", { count: "exact" });
      q = applyContainerFilters(q, params);
      q = q.order(dbSortCol, { ascending: asc }).range(skip, skip + limitNum - 1);
      const { data, error, count } = await q;
      if (error) throw error;
      containers = (data || []).map(mapContainer);
      total = count || 0;
    }

    const lockItems = mergeLocks && locked !== "false" ? await fetchLockItems(params) : [];
    let data;
    let finalTotal;
    if (mergeLocks) {
      const merged = mergeLockRows(containers, lockItems, sortObj);
      finalTotal = merged.length;
      data = merged.slice(skip, skip + limitNum);
    } else {
      finalTotal = total;
      data = containers.map((item) => ({ ...item, _source: "container" }));
    }

    data = await attachShippingLists(data);
    if (!req.user) {
      data = data.map((item) => Object.fromEntries(PUBLIC_FIELDS.filter((k) => k in item).map((k) => [k, item[k]])));
    }
    res.json({ data, total: finalTotal, page: pageNum, totalPages: Math.ceil(finalTotal / limitNum) });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/all", authMiddleware, async (req, res) => {
  try {
    const { search, shippingLine, size, year, dateFrom, dateTo, location, remark, locked } = req.query;
    const params = { search, shippingLine, size, year, dateFrom, dateTo, location, remark, locked };
    const sb = assertSupabase();
    let q = sb.from("containers").select("*");
    q = applyContainerFilters(q, params).order("created_at", { ascending: false });
    const { data, error } = await q;
    if (error) throw error;
    const containers = (data || []).map(mapContainer);
    const lockItems = hasAnyFilter(params) && locked !== "false" ? await fetchLockItems(params) : [];
    const allRows = mergeLockRows(containers, lockItems, { createdAt: -1 });
    res.json(await attachShippingLists(allRows));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post("/by-nos", authMiddleware, async (req, res) => {
  try {
    const { containerNos } = req.body;
    if (!containerNos || !containerNos.length) return res.json([]);
    const nos = containerNos.map((n) => String(n).toUpperCase());
    const sb = assertSupabase();
    const { data, error } = await sb.from("containers").select("*").in("container_no", nos).order("created_at", { ascending: false });
    if (error) throw error;
    res.json((data || []).map(mapContainer));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/frequencies", authMiddleware, async (req, res) => {
  try {
    const { search, shippingLine, size, year, dateFrom, dateTo, location, remark, locked } = req.query;
    const params = { search, shippingLine, size, year, dateFrom, dateTo, location, remark, locked };
    const sb = assertSupabase();
    let q = sb.from("containers").select("container_no");
    q = applyContainerFilters(q, params);
    const { data, error } = await q;
    if (error) throw error;
    const map = {};
    for (const r of data || []) map[r.container_no] = (map[r.container_no] || 0) + 1;

    if (locked !== "false") {
      const lockItems = await fetchLockItems(params);
      const lockNos = new Set();
      const lockCounts = {};
      for (const item of lockItems) {
        const k = `${item.containerNo}|${item.lockDate}`;
        if (lockNos.has(k)) continue;
        lockNos.add(k);
        lockCounts[item.containerNo] = (lockCounts[item.containerNo] || 0) + 1;
      }
      // mirror original: exclude container count if containerNo also in lock result set
      const lockResultNos = new Set(Object.keys(lockCounts));
      for (const no of lockResultNos) delete map[no];
      for (const [no, c] of Object.entries(lockCounts)) map[no] = (map[no] || 0) + c;
    }
    res.json(map);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/locations", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("containers").select("container_no,location").neq("location", "").not("location", "is", null);
    if (error) throw error;
    const map = {};
    for (const r of data || []) {
      if (!r.container_no || !r.location) continue;
      if (!map[r.container_no]) map[r.container_no] = new Set();
      map[r.container_no].add(r.location);
    }
    const out = {};
    for (const [k, v] of Object.entries(map)) out[k] = [...v];
    res.json(out);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/by-number/:containerNo", authMiddleware, async (req, res) => {
  try {
    const prefix = String(req.params.containerNo || "").toUpperCase();
    const sb = assertSupabase();
    const { data, error } = await sb.from("containers").select("*").ilike("container_no", `${escLike(prefix)}%`).order("created_at", { ascending: false }).limit(20);
    if (error) throw error;
    res.json((data || []).map(mapContainer));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get("/:id", authMiddleware, async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("containers").select("*").eq("id", req.params.id).maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Khong tim thay container" });
    res.json(mapContainer(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put("/:id", authMiddleware, async (req, res) => {
  try {
    const { containerNo, shippingLine, size, year, bay, location, remark, createdAt, hinhIn, hinhSC, folderIn, folderSC, folderSC2 } = req.body;
    const update = {};
    if (containerNo !== undefined) update.container_no = String(containerNo).toUpperCase();
    if (shippingLine !== undefined) update.shipping_line = shippingLine;
    if (size !== undefined) update.size = size;
    if (year !== undefined) update.year = year;
    if (bay !== undefined) update.bay = bay;
    if (location !== undefined) update.location = location;
    if (remark !== undefined) update.remark = remark;
    if (createdAt !== undefined) update.created_at = new Date(createdAt).toISOString();
    if (hinhIn !== undefined) update.hinh_in = !!hinhIn;
    if (hinhSC !== undefined) update.hinh_sc = !!hinhSC;
    if (folderIn !== undefined) update.folder_in = folderIn;
    if (folderSC !== undefined) update.folder_sc = folderSC;
    if (folderSC2 !== undefined) update.folder_sc2 = folderSC2;
    const sb = assertSupabase();
    const { data, error } = await sb.from("containers").update(update).eq("id", req.params.id).select().maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Khong tim thay container" });
    res.json(mapContainer(data));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.delete("/all", authMiddleware, roleMiddleware("Admin", "Supervisor"), async (req, res) => {
  try {
    const sb = assertSupabase();
    // delete all rows; need a filter - use neq id ''
    const { data, error } = await sb.from("containers").delete().neq("id", "").select("id");
    if (error) throw error;
    res.json({ message: `Da xoa tat ca ${(data || []).length} container` });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.delete("/:id", authMiddleware, roleMiddleware("Admin", "Supervisor"), async (req, res) => {
  try {
    const sb = assertSupabase();
    const { data, error } = await sb.from("containers").delete().eq("id", req.params.id).select("id").maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Khong tim thay container" });
    res.json({ message: "Da xoa container" });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

export default router;
