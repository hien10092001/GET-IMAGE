import { assertSupabase } from "./supabase.js";

const sb = () => assertSupabase();

export const mapUser = (r) => r && ({
  _id: r.id, id: r.id, username: r.username, password: r.password, role: r.role,
  createdAt: r.created_at, updatedAt: r.updated_at,
});

export const mapContainer = (r) => r && ({
  _id: r.id, id: r.id,
  containerNo: r.container_no,
  shippingLine: r.shipping_line || "",
  size: r.size || "",
  year: r.year || "",
  containerType: r.container_type || "",
  liftOn: !!r.lift_on,
  liftOff: !!r.lift_off,
  shiftMove: !!r.shift_move,
  repairStatus: r.repair_status || "Pending",
  bay: r.bay || "",
  location: r.location || "",
  remark: r.remark || "",
  locked: !!r.locked,
  hinhIn: !!r.hinh_in,
  hinhSC: !!r.hinh_sc,
  folderIn: r.folder_in || "",
  folderSC: r.folder_sc || "",
  folderSC2: r.folder_sc2 || "",
  createdBy: r.created_by || "system",
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const mapDepot = (r) => r && ({
  ...mapContainer(r),
  year: r.year || "",
});

export const unmapContainer = (b = {}, { includeCreatedAt = false } = {}) => {
  const o = {};
  if (b.containerNo !== undefined) o.container_no = String(b.containerNo).toUpperCase();
  if (b.shippingLine !== undefined) o.shipping_line = b.shippingLine || "";
  if (b.size !== undefined) o.size = b.size || "";
  if (b.year !== undefined) o.year = b.year || "";
  if (b.containerType !== undefined) o.container_type = b.containerType || "";
  if (b.liftOn !== undefined) o.lift_on = !!b.liftOn;
  if (b.liftOff !== undefined) o.lift_off = !!b.liftOff;
  if (b.shiftMove !== undefined) o.shift_move = !!b.shiftMove;
  if (b.repairStatus !== undefined) o.repair_status = b.repairStatus || "Pending";
  if (b.bay !== undefined) o.bay = b.bay;
  if (b.location !== undefined) o.location = b.location;
  if (b.remark !== undefined) o.remark = b.remark;
  if (b.locked !== undefined) o.locked = !!b.locked;
  if (b.hinhIn !== undefined) o.hinh_in = !!b.hinhIn;
  if (b.hinhSC !== undefined) o.hinh_sc = !!b.hinhSC;
  if (b.folderIn !== undefined) o.folder_in = b.folderIn || "";
  if (b.folderSC !== undefined) o.folder_sc = b.folderSC || "";
  if (b.folderSC2 !== undefined) o.folder_sc2 = b.folderSC2 || "";
  if (b.createdBy !== undefined) o.created_by = b.createdBy || "system";
  if (includeCreatedAt && b.createdAt) o.created_at = new Date(b.createdAt).toISOString();
  return o;
};

export async function sbSelect(table, { filters = [], or, order, limit, offset, range, select = "*" } = {}) {
  let q = sb().from(table).select(select, range ? { count: "exact" } : undefined);
  for (const f of filters) q = q[f.op](f.col, f.val);
  if (or) q = q.or(or);
  if (order) {
    const desc = String(order).startsWith("-");
    q = q.order(desc ? order.slice(1) : order, { ascending: !desc });
  }
  if (typeof offset === "number" && typeof limit === "number") q = q.range(offset, offset + limit - 1);
  else if (typeof limit === "number") q = q.limit(limit);
  const res = await q;
  if (res.error) throw res.error;
  return res;
}

export async function sbInsert(table, row) {
  const { data, error } = await sb().from(table).insert(row).select().single();
  if (error) throw error;
  return data;
}

export async function sbUpdateById(table, id, patch) {
  const { data, error } = await sb().from(table).update(patch).eq("id", id).select().single();
  if (error) throw error;
  return data;
}

export async function sbDeleteById(table, id) {
  const { data, error } = await sb().from(table).delete().eq("id", id).select().single();
  if (error) throw error;
  return data;
}
