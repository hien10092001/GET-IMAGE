import { Router } from "express";
import bcrypt from "bcryptjs";
import { generateToken, authMiddleware, roleMiddleware } from "../middleware/auth.js";
import { assertSupabase } from "../supabase.js";
import { mapUser } from "../db.js";

const router = Router();

router.post("/register", authMiddleware, roleMiddleware("Admin"), async (req, res) => {
  try {
    const { username, password, role } = req.body;
    if (!username || !password) {
      return res.status(400).json({ message: "Username va password la bat buoc" });
    }
    const supabase = assertSupabase();
    const { data: exists } = await supabase.from("users").select("id").eq("username", username).maybeSingle();
    if (exists) return res.status(400).json({ message: "Username da ton tai" });
    const hash = await bcrypt.hash(password, 10);
    const { data: user, error } = await supabase.from("users").insert({ username, password: hash, role: role || "User" }).select().single();
    if (error) throw error;
    const mapped = mapUser(user);
    const token = generateToken({ _id: mapped.id, username: mapped.username, role: mapped.role });
    res.status(201).json({ token, user: { id: mapped.id, username: mapped.username, role: mapped.role } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ message: "Username va password la bat buoc" });
    const supabase = assertSupabase();
    const { data: user } = await supabase.from("users").select("*").eq("username", username).maybeSingle();
    if (!user) return res.status(401).json({ message: "Sai tai khoan hoac mat khau" });
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).json({ message: "Sai tai khoan hoac mat khau" });
    const mapped = mapUser(user);
    const token = generateToken({ _id: mapped.id, username: mapped.username, role: mapped.role });
    res.json({ token, user: { id: mapped.id, username: mapped.username, role: mapped.role } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get("/me", authMiddleware, async (req, res) => {
  res.json({ user: req.user });
});

export default router;
