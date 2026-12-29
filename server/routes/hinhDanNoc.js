import { Router } from "express";
import { ZipArchive } from "archiver";
import XLSX from "xlsx-js-style";
import dayjs from "dayjs";
import { assertSupabase } from "../supabase.js";
import { optionalAuthMiddleware } from "../middleware/auth.js";

const router = Router();
router.use(optionalAuthMiddleware);

const CONTAINER_LETTER_VALUES = {
  A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18, I: 19,
  J: 20, K: 21, L: 23, M: 24, N: 25, O: 26, P: 27, Q: 28, R: 29,
  S: 30, T: 31, U: 32, V: 34, W: 35, X: 36, Y: 37, Z: 38,
};
const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/bmp"]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const CHUNK_SIZE = 100;
const IMAGE_META_SELECT = "id,item_id,file_name,mime_type,size,created_by,created_at";

const sb = () => assertSupabase();
const username = (req) => req.user?.username || "";

function normalizeDate(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  let y, mo, d;
  if (m) [, y, mo, d] = m;
  else {
    m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(raw);
    if (!m) return "";
    [, d, mo, y] = m;
  }
  const year = Number(y), month = Number(mo), day = Number(d);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() + 1 !== month || dt.getUTCDate() !== day) return "";
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function normalizeContainerNo(value) {
  return String(value || "").toUpperCase().trim().replace(/\s+/g, "");
}

// Kiểm tra số container theo chuẩn ISO 6346: 3 chữ cái chủ + U/J/Z + 6 số + 1 chữ số kiểm tra
function validateContainerNo(value) {
  const v = normalizeContainerNo(value);
  if (!v) return { ok: false, message: "Nhập số container" };
  if (v.length !== 11) return { ok: false, message: `Số container phải đúng 11 ký tự (hiện tại ${v.length})` };
  if (!/^[A-Z]{4}/.test(v)) return { ok: false, message: "4 ký tự đầu phải là chữ cái" };
  if (!/[UJZ]/.test(v[3])) return { ok: false, message: "Ký tự thứ 4 phải là U, J hoặc Z (mã loại thiết bị)" };
  if (!/^[A-Z]{4}\d{7}$/.test(v)) return { ok: false, message: "7 ký tự cuối phải là chữ số (6 số séri + 1 số kiểm tra)" };
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = v[i];
    sum += (CONTAINER_LETTER_VALUES[ch] !== undefined ? CONTAINER_LETTER_VALUES[ch] : Number(ch)) * (2 ** i);
  }
  const expected = (sum % 11) % 10;
  if (Number(v[10]) !== expected) {
    const suggestion = `${v.slice(0, 10)}${expected}`;
    return { ok: false, suggestion, message: `Sai chữ số kiểm tra (chữ số cuối phải là ${expected}; số đúng: ${suggestion})` };
  }
  return { ok: true, value: v };
}

function mapImage(img) {
  return img && {
    _id: img.id,
    id: img.id,
    itemId: img.item_id,
    fileName: img.file_name,
    mimeType: img.mime_type,
    size: img.size,
    url: `/api/hinh-dan-noc/images/${img.id}`,
    createdAt: img.created_at,
  };
}

function mapItem(row, images = []) {
  return row && {
    _id: row.id,
    id: row.id,
    containerNo: row.container_no,
    date: row.date,
    note: row.note || "",
    locked: !!row.locked,
    lockedAt: row.locked_at || null,
    periodId: row.period_id || null,
    createdBy: row.created_by || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    imageCount: images.length,
    images: images.map(mapImage),
  };
}

function mapPeriod(row, extra = {}) {
  return row && {
    id: row.id,
    name: row.name,
    createdBy: row.created_by || "",
    lockedAt: row.created_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    itemCount: 0,
    imageCount: 0,
    ...extra,
  };
}

async function chunkedIn(table, column, ids, select = "*") {
  const all = [];
  for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
    const { data, error } = await sb()
      .from(table)
      .select(select)
      .in(column, ids.slice(i, i + CHUNK_SIZE));
    if (error) throw error;
    all.push(...(data || []));
  }
  return all;
}

async function chunkedDelete(table, column, values) {
  for (let i = 0; i < values.length; i += CHUNK_SIZE) {
    const { error } = await sb().from(table).delete().in(column, values.slice(i, i + CHUNK_SIZE));
    if (error) throw error;
  }
}

async function nextPeriodName() {
  const base = `SẢN LƯƠNG DÁN NÓC ${dayjs().format("DD/MM/YYYY HH:mm")}`;
  const { data } = await sb().from("hinh_dan_noc_periods").select("name");
  const names = new Set((data || []).map((r) => r.name));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} (${n})`)) n++;
  return `${base} (${n})`;
}

async function loadItems(itemIds) {
  let rows;
  if (itemIds) {
    if (!itemIds.length) return [];
    rows = await chunkedIn("hinh_dan_noc_items", "id", itemIds);
  } else {
    const { data, error } = await sb().from("hinh_dan_noc_items").select("*")
      .order("date", { ascending: false })
      .order("container_no", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) throw error;
    rows = data || [];
  }
  return rows.map((r) => mapItem(r, []));
}

async function loadItemsWithImages(itemIds) {
  const items = await loadItems(itemIds);
  if (!items.length) return [];
  const images = await chunkedIn("hinh_dan_noc_images", "item_id", items.map((i) => i.id), IMAGE_META_SELECT);
  const byItem = new Map();
  for (const img of images) {
    const list = byItem.get(img.item_id) || [];
    list.push(img);
    byItem.set(img.item_id, list);
  }
  for (const list of byItem.values()) list.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  return items.map((i) => ({ ...i, imageCount: (byItem.get(i.id) || []).length, images: (byItem.get(i.id) || []).map(mapImage) }));
}

function uniqueZipName(used, name) {
  const clean = String(name || "image.jpg").replace(/[\\/:*?"<>|\r\n]+/g, "_").trim() || "image.jpg";
  if (!used.has(clean.toLowerCase())) {
    used.add(clean.toLowerCase());
    return clean;
  }
  const dot = clean.lastIndexOf(".");
  const base = dot > 0 ? clean.slice(0, dot) : clean;
  const ext = dot > 0 ? clean.slice(dot) : "";
  let n = 2;
  while (used.has(`${base}_${n}${ext}`.toLowerCase())) n++;
  const next = `${base}_${n}${ext}`;
  used.add(next.toLowerCase());
  return next;
}

function parseImageInput(body) {
  const mimeType = String(body?.mimeType || "").toLowerCase();
  const rawData = String(body?.data || "").trim();
  if (!ALLOWED_MIMES.has(mimeType)) return { error: "Định dạng ảnh không hỗ trợ (chỉ jpg, png, webp, gif, bmp)" };
  const base64 = rawData.includes(",") ? rawData.slice(rawData.indexOf(",") + 1) : rawData;
  const clean = base64.replace(/\s+/g, "");
  if (!clean || !/^[A-Za-z0-9+/=]+$/.test(clean)) return { error: "Dữ liệu ảnh không hợp lệ" };
  const size = Buffer.from(clean, "base64").length;
  if (!size) return { error: "Dữ liệu ảnh rỗng" };
  if (size > MAX_IMAGE_BYTES) return { error: "Ảnh vượt quá 10MB", status: 413 };
  const fileName = String(body?.fileName || `image_${Date.now()}.jpg`).replace(/[\\/:*?"<>|\r\n]+/g, "_").slice(0, 180);
  return { row: { file_name: fileName, mime_type: mimeType, size, data: clean } };
}

function selectedIdsFromBody(body) {
  const ids = body?.ids;
  return Array.isArray(ids) ? [...new Set(ids.map((x) => String(x || "").trim()).filter(Boolean))] : null;
}

function sendError(res, err, fallback = "Lỗi xử lý dữ liệu") {
  const msg = String(err?.message || "");
  if (err?.code === "PGRST205" || err?.code === "42P01" || /Could not find the table|relation .* does not exist/i.test(msg)) {
    return res.status(503).json({
      code: "MISSING_TABLE",
      message: "Chưa tạo bảng Hình dán nóc trên Supabase. Vui lòng chạy file supabase/hinh_dan_noc.sql trong Supabase SQL Editor rồi bấm Làm mới.",
    });
  }
  return res.status(500).json({ message: msg || fallback });
}

function sendBlobError(err, res) {
  if (err?.code === "404" || err?.status === 404) return res.status(404).json({ message: err.message || "Không có dữ liệu để tải" });
  return sendError(res, err, "Tải file thất bại");
}

router.get("/", async (_req, res) => {
  try {
    const items = await loadItemsWithImages();
    res.json(items);
  } catch (err) {
    sendError(res, err);
  }
});

router.post("/", async (req, res) => {
  try {
    const check = validateContainerNo(req.body?.containerNo);
    if (!check.ok) return res.status(400).json({ message: check.message, suggestion: check.suggestion || null });
    const containerNo = check.value;
    const date = normalizeDate(req.body?.date);
    if (!date) return res.status(400).json({ message: "Ngày không hợp lệ" });
    const rawImages = Array.isArray(req.body?.images) ? req.body.images.slice(0, 200) : [];
    const parsedImages = [];
    for (const img of rawImages) {
      const parsed = parseImageInput(img);
      if (parsed.error) return res.status(parsed.status || 400).json({ message: `${img?.fileName || "Ảnh"}: ${parsed.error}` });
      parsedImages.push(parsed.row);
    }
    const { data, error } = await sb().from("hinh_dan_noc_items").insert({
      container_no: containerNo,
      date,
      note: String(req.body?.note || "").trim(),
      created_by: username(req),
    }).select().single();
    if (error) {
      if (error.code === "23505") return res.status(409).json({ message: `Container ${containerNo} ngày ${dayjs(date).format("DD/MM/YYYY")} đã tồn tại` });
      throw error;
    }
    let insertedImages = [];
    if (parsedImages.length) {
      const rows = parsedImages.map((r) => ({ ...r, item_id: data.id, created_by: username(req) }));
      for (let i = 0; i < rows.length; i += 20) {
        const { data: batch, error: imgError } = await sb().from("hinh_dan_noc_images")
          .insert(rows.slice(i, i + 20)).select(IMAGE_META_SELECT);
        if (imgError) {
          await sb().from("hinh_dan_noc_items").delete().eq("id", data.id);
          throw imgError;
        }
        insertedImages.push(...(batch || []));
      }
    }
    res.status(201).json(mapItem(data, insertedImages));
  } catch (err) {
    sendError(res, err);
  }
});

router.put("/:id", async (req, res) => {
  try {
    const { data: current } = await sb().from("hinh_dan_noc_items").select("*").eq("id", req.params.id).maybeSingle();
    if (!current) return res.status(404).json({ message: "Không tìm thấy item" });
    if (current.locked) return res.status(400).json({ message: "Item đã chốt, vui lòng mở chốt trước khi chỉnh sửa" });
    const patch = {};
    if (req.body?.containerNo !== undefined) {
      const check = validateContainerNo(req.body.containerNo);
      if (!check.ok) return res.status(400).json({ message: check.message, suggestion: check.suggestion || null });
      patch.container_no = check.value;
    }
    if (req.body?.date !== undefined) {
      const date = normalizeDate(req.body.date);
      if (!date) return res.status(400).json({ message: "Ngày không hợp lệ" });
      patch.date = date;
    }
    if (req.body?.note !== undefined) patch.note = String(req.body.note || "").trim();
    if (!Object.keys(patch).length) return res.json(mapItem(current, []));
    const { data, error } = await sb().from("hinh_dan_noc_items").update(patch).eq("id", req.params.id).select().single();
    if (error) {
      if (error.code === "23505") return res.status(409).json({ message: "Container + ngày này đã tồn tại" });
      throw error;
    }
    const { data: images } = await sb().from("hinh_dan_noc_images").select("*").eq("item_id", data.id);
    res.json(mapItem(data, images || []));
  } catch (err) {
    sendError(res, err);
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const { data: current } = await sb().from("hinh_dan_noc_items").select("*").eq("id", req.params.id).maybeSingle();
    if (!current) return res.status(404).json({ message: "Không tìm thấy item" });
    if (current.locked) return res.status(400).json({ message: "Item đã chốt, vui lòng mở chốt trước khi xóa" });
    const { error } = await sb().from("hinh_dan_noc_items").delete().eq("id", req.params.id);
    if (error) throw error;
    res.json({ message: "Đã xóa" });
  } catch (err) {
    sendError(res, err);
  }
});

router.get("/periods", async (_req, res) => {
  try {
    const { data: periods, error } = await sb().from("hinh_dan_noc_periods").select("*").order("created_at", { ascending: false });
    if (error) throw error;
    const { data: items } = await sb().from("hinh_dan_noc_items").select("id,period_id");
    const { data: images } = await sb().from("hinh_dan_noc_images").select("item_id");
    const itemCount = new Map();
    for (const it of items || []) {
      if (!it.period_id) continue;
      itemCount.set(it.period_id, (itemCount.get(it.period_id) || 0) + 1);
    }
    const imageCount = new Map();
    for (const img of images || []) imageCount.set(img.item_id, (imageCount.get(img.item_id) || 0) + 1);
    const imageByPeriod = new Map();
    for (const it of items || []) {
      if (!it.period_id) continue;
      imageByPeriod.set(it.period_id, (imageByPeriod.get(it.period_id) || 0) + (imageCount.get(it.id) || 0));
    }
    res.json((periods || []).map((p) => mapPeriod(p, {
      itemCount: itemCount.get(p.id) || 0,
      imageCount: imageByPeriod.get(p.id) || 0,
    })));
  } catch (err) {
    sendError(res, err);
  }
});

router.post("/periods", async (req, res) => {
  try {
    const ids = selectedIdsFromBody(req.body);
    if (!ids?.length) return res.status(400).json({ message: "Vui lòng chọn ít nhất 1 cont để chốt" });
    const rows = await chunkedIn("hinh_dan_noc_items", "id", ids);
    const eligible = rows.filter((r) => !r.locked && !r.period_id).map((r) => r.id);
    if (!eligible.length) return res.status(400).json({ message: "Các cont đã chọn đều đã chốt hoặc thuộc kì khác" });
    const name = await nextPeriodName();
    const { data: period, error: periodError } = await sb().from("hinh_dan_noc_periods")
      .insert({ name, created_by: username(req) })
      .select().single();
    if (periodError) throw periodError;
    const now = new Date().toISOString();
    for (let i = 0; i < eligible.length; i += CHUNK_SIZE) {
      const { error } = await sb().from("hinh_dan_noc_items")
        .update({ locked: true, locked_at: now, period_id: period.id })
        .in("id", eligible.slice(i, i + CHUNK_SIZE));
      if (error) throw error;
    }
    res.status(201).json({ period: mapPeriod(period, { itemCount: eligible.length }), updated: eligible.length });
  } catch (err) {
    sendError(res, err);
  }
});

router.delete("/periods/:id", async (req, res) => {
  try {
    const { data: period } = await sb().from("hinh_dan_noc_periods").select("*").eq("id", req.params.id).maybeSingle();
    if (!period) return res.status(404).json({ message: "Không tìm thấy kì" });
    const { data: items, error: itemsError } = await sb().from("hinh_dan_noc_items").select("id").eq("period_id", period.id);
    if (itemsError) throw itemsError;
    const itemIds = (items || []).map((r) => r.id);
    const images = await chunkedIn("hinh_dan_noc_images", "item_id", itemIds, "id");
    if (itemIds.length) await chunkedDelete("hinh_dan_noc_images", "item_id", itemIds);
    const { error: delItemsError } = await sb().from("hinh_dan_noc_items").delete().eq("period_id", period.id);
    if (delItemsError) throw delItemsError;
    const { error: delPeriodError } = await sb().from("hinh_dan_noc_periods").delete().eq("id", period.id);
    if (delPeriodError) throw delPeriodError;
    res.json({ message: "Đã xóa kì và toàn bộ dữ liệu trong kì", deletedItems: itemIds.length, deletedImages: (images || []).length });
  } catch (err) {
    sendError(res, err);
  }
});

// Mở chốt: đưa cont ra khỏi kì, giữ nguyên dữ liệu và hình
router.post("/lock", async (req, res) => {
  try {
    const ids = selectedIdsFromBody(req.body);
    if (!ids?.length) return res.status(400).json({ message: "Vui lòng chọn ít nhất 1 cont" });
    if (req.body?.locked === true) {
      return res.status(400).json({ message: "Dùng nút Chốt sản lượng để tạo kì mới" });
    }
    const { data, error } = await sb().from("hinh_dan_noc_items")
      .update({ locked: false, locked_at: null, period_id: null })
      .in("id", ids)
      .select();
    if (error) throw error;
    res.json({ updated: (data || []).length, locked: false });
  } catch (err) {
    sendError(res, err);
  }
});

router.post("/:id/images", async (req, res) => {
  try {
    const { data: item } = await sb().from("hinh_dan_noc_items").select("*").eq("id", req.params.id).maybeSingle();
    if (!item) return res.status(404).json({ message: "Không tìm thấy item" });
    if (item.locked) return res.status(400).json({ message: "Item đã chốt, vui lòng mở chốt trước khi upload hình" });
    const parsed = parseImageInput(req.body);
    if (parsed.error) return res.status(parsed.status || 400).json({ message: parsed.error });
    const { data, error } = await sb().from("hinh_dan_noc_images").insert({
      ...parsed.row,
      item_id: item.id,
      created_by: username(req),
    }).select(IMAGE_META_SELECT).single();
    if (error) throw error;
    res.status(201).json(mapImage(data));
  } catch (err) {
    sendError(res, err);
  }
});

router.get("/images/:imageId", async (req, res) => {
  try {
    const { data: img, error } = await sb().from("hinh_dan_noc_images").select("mime_type,data").eq("id", req.params.imageId).maybeSingle();
    if (error) throw error;
    if (!img) return res.status(404).json({ message: "Không tìm thấy hình" });
    res.setHeader("Content-Type", img.mime_type || "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.send(Buffer.from(img.data, "base64"));
  } catch (err) {
    sendError(res, err);
  }
});

router.delete("/images/:imageId", async (req, res) => {
  try {
    const { data: img } = await sb().from("hinh_dan_noc_images").select("*, item:hinh_dan_noc_items(locked)").eq("id", req.params.imageId).maybeSingle();
    if (!img) return res.status(404).json({ message: "Không tìm thấy hình" });
    if (img.item?.locked) return res.status(400).json({ message: "Item đã chốt, vui lòng mở chốt trước khi xóa hình" });
    const { error } = await sb().from("hinh_dan_noc_images").delete().eq("id", req.params.imageId);
    if (error) throw error;
    res.json({ message: "Đã xóa hình" });
  } catch (err) {
    sendError(res, err);
  }
});

async function buildExcelBuffer(items) {
  const border = {
    top: { style: "thin", color: { rgb: "000000" } },
    bottom: { style: "thin", color: { rgb: "000000" } },
    left: { style: "thin", color: { rgb: "000000" } },
    right: { style: "thin", color: { rgb: "000000" } },
  };
  const headerStyle = {
    font: { bold: true },
    fill: { patternType: "solid", fgColor: { rgb: "FFFF00" } },
    border,
    alignment: { horizontal: "center", vertical: "center", wrapText: true },
  };
  const bodyStyle = { border, alignment: { vertical: "center" } };
  const centerStyle = { border, alignment: { horizontal: "center", vertical: "center" } };
  const rows = [
    ["STT", "SỐ CONT", "NGÀY", "GHI CHÚ"],
    ...items.map((item, idx) => [
      idx + 1,
      item.containerNo,
      item.date ? dayjs(item.date).format("DD/MM/YYYY") : "",
      item.note,
    ]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 6 }, { wch: 16 }, { wch: 14 }, { wch: 40 }];
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell) cell.s = r === 0 ? headerStyle : (c === 0 || c === 2 ? centerStyle : bodyStyle);
    }
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "HINH DAN NOC");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}

// includeExcel=true: gộp Excel + toàn bộ hình trong 1 file ZIP duy nhất (tránh trình duyệt chặn tải nhiều file)
router.post("/download/zip", async (req, res) => {
  try {
    const ids = selectedIdsFromBody(req.body);
    const includeExcel = req.body?.includeExcel === true;
    const items = await loadItems(ids || undefined);
    if (!items.length) return res.status(404).json({ message: "Không có dữ liệu để tải" });
    const imageRows = await chunkedIn("hinh_dan_noc_images", "item_id", items.map((i) => i.id));
    const byItem = new Map();
    for (const img of imageRows) {
      const list = byItem.get(img.item_id) || [];
      list.push(img);
      byItem.set(img.item_id, list);
    }
    const entries = [];
    for (const item of items) {
      const folder = `${item.containerNo}_${item.date}`.replace(/[\\/:*?"<>|]+/g, "_");
      const used = new Set();
      for (const img of byItem.get(item.id) || []) {
        entries.push({
          path: `${folder}/${uniqueZipName(used, img.file_name)}`,
          buffer: Buffer.from(img.data, "base64"),
        });
      }
    }
    if (!entries.length && !includeExcel) return res.status(404).json({ message: "Không có hình ảnh để tải" });
    const stamp = dayjs().format("YYYY-MM-DD");
    if (includeExcel) {
      entries.unshift({
        path: `DANH_SACH_HINH_DAN_NOC_${stamp}.xlsx`,
        buffer: await buildExcelBuffer(items),
      });
    }
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="HINH_DAN_NOC${includeExcel ? "_FULL" : ""}_${stamp}.zip"`);
    const archive = new ZipArchive({ store: true });
    archive.on("error", (err) => {
      if (!res.headersSent) res.status(500).json({ message: "Không tạo được file ZIP", detail: err.message });
      else res.destroy(err);
    });
    archive.pipe(res);
    for (const entry of entries) archive.append(entry.buffer, { name: entry.path });
    await archive.finalize();
  } catch (err) {
    sendBlobError(err, res);
  }
});

router.post("/download/excel", async (req, res) => {
  try {
    const ids = selectedIdsFromBody(req.body);
    const items = await loadItems(ids || undefined);
    if (!items.length) return res.status(404).json({ message: "Không có dữ liệu để tải" });
    const buffer = await buildExcelBuffer(items);
    const stamp = dayjs().format("YYYY-MM-DD");
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="DANH_SACH_HINH_DAN_NOC_${stamp}.xlsx"`);
    res.send(buffer);
  } catch (err) {
    sendBlobError(err, res);
  }
});

export default router;
