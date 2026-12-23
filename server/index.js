import "dotenv/config";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import todoRoutes from "./routes/todos.js";
import authRoutes from "./routes/auth.js";
import containerRoutes from "./routes/containers.js";
import depotRoutes from "./routes/depots.js";
import lockRoutes from "./routes/locks.js";
import shippingListRoutes from "./routes/shippingLists.js";
import classificationRoutes from "./routes/classification.js";
import sanLuongHTRoutes from "./routes/sanLuongHT.js";
import slScPadRoutes from "./routes/slScPad.js";
import cleanupRoutes from "./routes/cleanup.js";
import backupRoutes from "./routes/backup.js";
import emailRoutes from "./routes/email.js";
import referenceRoutes from "./routes/references.js";
import publicImageRoutes from "./routes/publicImages.js";
import { assertSupabase } from "./supabase.js";

if (!process.env.UV_THREADPOOL_SIZE) process.env.UV_THREADPOOL_SIZE = "64";

const app = express();
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/get-image";

app.use(cors());
app.use(express.json({ limit: "50mb" }));

app.use("/api/todos", todoRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/containers", containerRoutes);
app.use("/api/depots", depotRoutes);
app.use("/api/locks", lockRoutes);
app.use("/api/shipping-lists", shippingListRoutes);
app.use("/api/classification", classificationRoutes);
app.use("/api/sanluong-ht", sanLuongHTRoutes);
app.use("/api/sl-sc-pad", slScPadRoutes);
app.use("/api/cleanup", cleanupRoutes);
app.use("/api/backup", backupRoutes);
app.use("/api/email", emailRoutes);
app.use("/api/references", referenceRoutes);
app.use("/api/public-images", publicImageRoutes);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distPath = path.resolve(__dirname, "../dist");
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api")) return next();
    res.sendFile(path.join(distPath, "index.html"));
  });
}

async function seedAdmin() {
  const supabase = assertSupabase();
  const { data: admin } = await supabase.from("users").select("id").eq("username", "admin").maybeSingle();
  if (!admin) {
    const password = await bcrypt.hash("admin123", 10);
    await supabase.from("users").insert({ username: "admin", password, role: "Admin" });
    console.log("Created default admin user (admin / admin123)");
  }
  const { data: baogia } = await supabase.from("users").select("id").eq("username", "baogia").maybeSingle();
  if (!baogia) {
    const password = await bcrypt.hash("123456", 10);
    await supabase.from("users").insert({ username: "baogia", password, role: "User" });
    console.log("Created baogia user (baogia / 123456)");
  }
}

async function ensureDefaultTab() {
  const supabase = assertSupabase();
  const { data: hasDefault } = await supabase.from("san_luong_tabs").select("id").eq("is_default", true).maybeSingle();
  if (hasDefault) return;
  const { data: first } = await supabase.from("san_luong_tabs").select("id,name").order("order", { ascending: true }).order("created_at", { ascending: true }).limit(1).maybeSingle();
  if (first) {
    await supabase.from("san_luong_tabs").update({ is_default: true }).eq("id", first.id);
    console.log(`Marked tab ${first.name} as default (protected)`);
    return;
  }
  await supabase.from("san_luong_tabs").insert({ name: "SL KHO", kind: "dry", order: 0, is_default: true });
  console.log("Created default San luong HT tab (SL KHO)");
}

async function getOrCreateTab(kind) {
  const supabase = assertSupabase();
  const { data: existing } = await supabase.from("san_luong_tabs").select("*").eq("kind", kind).order("order", { ascending: true }).order("created_at", { ascending: true }).limit(1).maybeSingle();
  if (existing) return existing;
  const { data: maxOrderDoc } = await supabase.from("san_luong_tabs").select("order").order("order", { ascending: false }).limit(1).maybeSingle();
  const { data } = await supabase.from("san_luong_tabs").insert({
    name: kind === "reefer" ? "SL LANH" : "SL KHO",
    kind,
    order: (maxOrderDoc?.order || 0) + 1,
  }).select().single();
  return data;
}

async function seedSanLuongTabs() {
  const supabase = assertSupabase();
  const { data: legacy } = await supabase.from("san_luong_ht").select("id,kind,tab_id").or("tab_id.is.null,tab_id.eq.");
  const rows = legacy || [];
  if (!rows.length) { await ensureDefaultTab(); return; }
  const byKind = { dry: [], reefer: [] };
  rows.forEach(row => { byKind[row.kind === "reefer" ? "reefer" : "dry"].push(row.id); });
  for (const kind of ["dry", "reefer"]) {
    if (!byKind[kind].length) continue;
    const tab = await getOrCreateTab(kind);
    await supabase.from("san_luong_ht").update({ tab_id: String(tab.id) }).in("id", byKind[kind]);
    console.log(`Assigned ${byKind[kind].length} San luong HT rows to tab ${tab.name}`);
  }
  await ensureDefaultTab();
}

async function start() {
  try {
    assertSupabase();
    console.log("Supabase configured");
    // Keep MongoDB connected during transition (backup/legacy) until user confirms OK.
    if (MONGO_URI) {
      mongoose.connect(MONGO_URI).then(() => console.log("MongoDB connected (legacy backup)")).catch((e) => console.warn("MongoDB not connected (legacy backup):", e.message));
    }
    await seedAdmin();
    await seedSanLuongTabs();
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT} (Supabase primary, MongoDB backup)`);
    });
  } catch (err) {
    console.error("Startup error:", err.message);
    process.exit(1);
  }
}

start();
