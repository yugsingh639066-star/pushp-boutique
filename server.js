// server.js
// Simple Express backend storing data in JSON files + image uploads
const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const bcrypt = require('bcrypt');

const app = express();
const PORT = process.env.PORT || 3000;

const DATA_DIR = __dirname;
const BOOKINGS_FILE = path.join(DATA_DIR, 'bookings.json');
const OWNER_FILE = path.join(DATA_DIR, 'owner.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

// ensure files & folders
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(BOOKINGS_FILE)) fs.writeFileSync(BOOKINGS_FILE, '[]', 'utf8');
if (!fs.existsSync(OWNER_FILE)) {
  // default owner password = pushp123 (hashed)
  const defaultPwd = 'pushp123';
  const hash = bcrypt.hashSync(defaultPwd, 10);
  fs.writeFileSync(OWNER_FILE, JSON.stringify({ pwdHash: hash }, null, 2), 'utf8');
  console.log('Created owner.json with default password: pushp123');
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(UPLOADS_DIR));
app.use(express.static(path.join(__dirname, 'public')));

// multer for uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const name = Date.now() + '-' + Math.random().toString(36).slice(2,8) + path.extname(file.originalname);
    cb(null, name);
  }
});
const upload = multer({ storage });

// helpers
function readBookings(){ return JSON.parse(fs.readFileSync(BOOKINGS_FILE, 'utf8') || '[]'); }
function writeBookings(data){ fs.writeFileSync(BOOKINGS_FILE, JSON.stringify(data, null, 2), 'utf8'); }
function readOwner(){ return JSON.parse(fs.readFileSync(OWNER_FILE, 'utf8') || '{}'); }
function writeOwner(obj){ fs.writeFileSync(OWNER_FILE, JSON.stringify(obj, null, 2), 'utf8'); }

// ---- API ----

// get gallery images (uploaded)
app.get('/api/gallery', (req,res)=>{
  // show files in uploads dir + also any remote placeholders if wanted
  const files = fs.readdirSync(UPLOADS_DIR).filter(f => !f.startsWith('.'));
  // map to accessible URLs
  const urls = files.map(f => ({ src: '/uploads/' + f, name: f }));
  res.json(urls);
});

// upload image (owner)
app.post('/api/gallery/upload', upload.single('image'), (req,res)=>{
  if(!req.file) return res.status(400).json({ error: 'No file' });
  res.json({ ok:true, src: '/uploads/' + req.file.filename });
});

// like image (store like counts in bookings.json? simpler: return ok — frontend can count likes locally)
// (optional) we skip persistent likes for simplicity, but endpoint included
app.post('/api/gallery/like', express.json(), (req,res)=>{
  // body: { src: "/uploads/..." }
  // For demo: respond ok
  res.json({ ok:true });
});

// create booking (customer) — supports an optional design image file
app.post('/api/bookings', upload.single('design'), (req,res)=>{
  const { name, contact, date, type, size, details } = req.body;
  if(!name || !contact || !date || !type) return res.status(400).json({ error: 'missing fields' });

  const bookings = readBookings();
  const id = 'PB-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,5).toUpperCase();
  const design = req.file ? '/uploads/' + req.file.filename : '';
  const rec = {
    id, name, contact, date, type, size: size||'', details: details||'', design,
    status: 'Pending', ownerReply: '', completionDate: '', notified: false, createdAt: Date.now()
  };
  bookings.unshift(rec);
  writeBookings(bookings);
  res.json({ ok:true, id });
});

// get all bookings (owner)
app.get('/api/bookings', (req,res)=>{
  const bookings = readBookings();
  res.json(bookings);
});

// get bookings for a customer by name
app.get('/api/bookings/customer/:name', (req,res)=>{
  const name = req.params.name;
  const list = readBookings().filter(b => b.name === name);
  res.json(list);
});

// owner login (compare password)
app.post('/api/owner/login', express.json(), async (req,res)=>{
  const { password } = req.body;
  if(!password) return res.status(400).json({ error:'password required' });
  const owner = readOwner();
  const ok = await bcrypt.compare(password, owner.pwdHash || '');
  if(ok) return res.json({ ok:true });
  res.status(401).json({ ok:false, error:'wrong password' });
});

// owner change password
app.post('/api/owner/change', express.json(), async (req,res)=>{
  const { newPwd } = req.body;
  if(!newPwd) return res.status(400).json({ error:'newPwd required' });
  const hash = await bcrypt.hash(newPwd, 10);
  writeOwner({ pwdHash: hash });
  res.json({ ok:true });
});

// owner updates booking: status / ownerReply / completionDate
app.post('/api/bookings/:id/update', express.json(), (req,res)=>{
  const id = req.params.id;
  const { status, ownerReply, completionDate } = req.body;
  const bookings = readBookings();
  const idx = bookings.findIndex(b => b.id === id);
  if(idx === -1) return res.status(404).json({ error:'not found' });
  if(status) bookings[idx].status = status;
  if(typeof ownerReply === 'string') bookings[idx].ownerReply = ownerReply;
  if(completionDate) bookings[idx].completionDate = completionDate;
  bookings[idx].notified = true;
  writeBookings(bookings);
  res.json({ ok:true });
});

// messages chat per booking
app.post('/api/bookings/:id/message', express.json(), (req,res)=>{
  const id = req.params.id;
  const { sender, text } = req.body;
  if(!sender || !text) return res.status(400).json({ error:'sender and text required' });
  // store messages inside bookings.json -> add messages array per booking
  const bookings = readBookings();
  const idx = bookings.findIndex(b => b.id === id);
  if(idx === -1) return res.status(404).json({ error:'booking not found' });
  bookings[idx].messages = bookings[idx].messages || [];
  bookings[idx].messages.push({ sender, text, ts: Date.now() });
  bookings[idx].notified = true;
  writeBookings(bookings);
  res.json({ ok:true });
});

app.get('/api/bookings/:id/messages', (req,res)=>{
  const id = req.params.id;
  const bookings = readBookings();
  const bk = bookings.find(b => b.id === id);
  if(!bk) return res.status(404).json({ error:'not found' });
  res.json(bk.messages || []);
});

// mark notified seen (customer visited)
app.post('/api/bookings/:id/notifiedSeen', express.json(), (req,res)=>{
  const id = req.params.id;
  const bookings = readBookings();
  const idx = bookings.findIndex(b => b.id === id);
  if(idx === -1) return res.status(404).json({ error:'not found' });
  bookings[idx].notified = false;
  writeBookings(bookings);
  res.json({ ok:true });
});

// fallback - serve index.html
app.get('*', (req,res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// start
app.listen(PORT, ()=> console.log(`Pushp Boutique running: http://localhost:${PORT}`));
