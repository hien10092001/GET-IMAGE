import "dotenv/config";
import mongoose from "mongoose";
import { createClient } from "@supabase/supabase-js";

const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/get-image";
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
if (!url || !key) throw new Error("Missing SUPABASE_URL or SUPABASE_SECRET_KEY");

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const toId = (v) => (v?._id ? String(v._id) : v?.id ? String(v.id) : undefined);
const toIso = (v) => (v ? new Date(v).toISOString() : new Date().toISOString());
const clean = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

async function upsert(table, rows, chunk = 500) {
  if (!rows.length) return 0;
  for (let i = 0; i < rows.length; i += chunk) {
    const batch = rows.slice(i, i + chunk);
    const { error } = await supabase.from(table).upsert(batch, { onConflict: "id" });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
  return rows.length;
}

async function migrateCollection(name, mapper, table = name) {
  const docs = await mongoose.connection.db.collection(name).find({}).toArray();
  const rows = docs.map(mapper).filter(Boolean);
  const n = await upsert(table, rows);
  console.log(`${name} -> ${table}: ${n}`);
}

async function main() {
  await mongoose.connect(MONGO_URI);
  console.log("Connected MongoDB");

  await migrateCollection("users", (d) => clean({
    id: toId(d), username: d.username, password: d.password, role: d.role || "User",
    created_at: toIso(d.createdAt), updated_at: toIso(d.updatedAt),
  }));

  const mapContainerLike = (d) => clean({
    id: toId(d),
    container_no: String(d.containerNo || "").toUpperCase(),
    shipping_line: d.shippingLine || "",
    size: d.size || "",
    year: d.year ?? "",
    container_type: d.containerType || "",
    lift_on: !!d.liftOn, lift_off: !!d.liftOff, shift_move: !!d.shiftMove,
    repair_status: d.repairStatus || "Pending",
    bay: d.bay ?? null, location: d.location ?? null, remark: d.remark ?? null,
    locked: !!d.locked, hinh_in: !!d.hinhIn, hinh_sc: !!d.hinhSC,
    folder_in: d.folderIn || "", folder_sc: d.folderSC || "", folder_sc2: d.folderSC2 || "",
    created_by: d.createdBy || "system",
    created_at: toIso(d.createdAt), updated_at: toIso(d.updatedAt),
  });

  await migrateCollection("containers", mapContainerLike);
  await migrateCollection("depots", (d) => { const r = mapContainerLike(d); delete r.year; return r; });

  await migrateCollection("shippinglists", (d) => clean({
    id: toId(d), name: d.name, shipping_line: d.shippingLine || "",
    items: Array.isArray(d.items) ? d.items : [], created_by: d.createdBy || "",
    created_at: toIso(d.createdAt), updated_at: toIso(d.updatedAt),
  }), "shipping_lists");

  await migrateCollection("productionlocks", (d) => clean({
    id: toId(d), date: d.date, shift: d.shift, type: d.type || "container",
    items: Array.isArray(d.items) ? d.items : [], created_by: d.createdBy || "system",
    created_at: toIso(d.createdAt), updated_at: toIso(d.updatedAt),
  }), "production_locks");

  await migrateCollection("sanluongtabs", (d) => clean({
    id: toId(d), name: d.name, kind: d.kind || "dry",
    enable_sit_cang: !!d.enableSitCang, order: Number(d.order || 0), is_default: !!d.isDefault,
    created_at: toIso(d.createdAt), updated_at: toIso(d.updatedAt),
  }), "san_luong_tabs");

  await migrateCollection("sanluonghts", (d) => clean({
    id: toId(d), kind: d.kind || "dry", tab_id: d.tabId || "",
    container_no: String(d.containerNo || "").toUpperCase(),
    n_bg: d.nBg || "", n_apr: d.nApr || "", sztp: d.sztp || "",
    n_complete: d.nComplete || "", n_sc: d.nSc || "", n_vs: d.nVs || "",
    n_pti: d.nPti || "", n_gui_hinh: d.nGuiHinh || "", remark: d.remark || "",
    tien_apr: d.tienApr || "", tien_ht: d.tienHt || "",
    chi_tiet_sc: d.chiTietSc || "", chi_tiet_bg: d.chiTietBg || "", chi_tiet_app: d.chiTietApp || "",
    order: Number(d.order || 0),
    created_at: toIso(d.createdAt), updated_at: toIso(d.updatedAt),
  }), "san_luong_ht");

  await migrateCollection("eorhistories", (d) => clean({
    id: toId(d), tab_id: d.tabId || "", name: d.name || "", source_file: d.sourceFile || "",
    estimate_date: d.estimateDate || "", row_count: Number(d.rowCount || 0),
    rows: Array.isArray(d.rows) ? d.rows : [],
    created_at: toIso(d.createdAt), updated_at: toIso(d.updatedAt),
  }), "eor_histories");

  await migrateCollection("references", (d) => clean({
    id: toId(d), scope: d.scope, type: d.type, items: Array.isArray(d.items) ? d.items : [],
    created_at: toIso(d.createdAt), updated_at: toIso(d.updatedAt),
  }), "references_data");

  await migrateCollection("classifications", (d) => clean({
    id: toId(d), key: d.key || "main",
    dsc: Array.isArray(d.dsc) ? d.dsc : [], xu_li: Array.isArray(d.xuLi) ? d.xuLi : [], vs: Array.isArray(d.vs) ? d.vs : [],
    created_at: toIso(d.createdAt), updated_at: toIso(d.updatedAt),
  }));

  await migrateCollection("slscpadhistories", (d) => clean({
    id: toId(d), period: d.period || "", count: Number(d.count || 0),
    total_hang: Number(d.totalHang || 0), total_hung: Number(d.totalHung || 0),
    items: Array.isArray(d.items) ? d.items : [],
    created_at: toIso(d.createdAt), updated_at: toIso(d.updatedAt),
  }), "sl_sc_pad_histories");

  await migrateCollection("slscpads", (d) => clean({
    id: toId(d), line: d.line || "", container_no: String(d.containerNo || "").toUpperCase(),
    sztp: d.sztp || "", ngay_sc: d.ngaySc || "",
    tien_hang: Number(d.tienHang || 0), tien_hung_thinh: Number(d.tienHungThinh || 0),
    remark: d.remark || "", order: Number(d.order || 0),
    output_id: d.outputId ? String(d.outputId) : null,
    output_at: d.outputAt ? toIso(d.outputAt) : null,
    created_at: toIso(d.createdAt), updated_at: toIso(d.updatedAt),
  }), "sl_sc_pad");

  await migrateCollection("todos", (d) => clean({
    id: toId(d), title: d.title, completed: !!d.completed, date: d.date, session: d.session || "morning",
    created_at: toIso(d.createdAt), updated_at: toIso(d.updatedAt),
  }));

  await mongoose.disconnect();
  console.log("Done.");
}

main().catch((e) => { console.error(e); process.exit(1); });
